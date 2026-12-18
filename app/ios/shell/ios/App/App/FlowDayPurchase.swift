import Capacitor
import StoreKit
import UIKit

@objc(FlowDayPurchase)
final class FlowDayPurchase: CAPPlugin, CAPBridgedPlugin {
    let identifier = "FlowDayPurchase"
    let jsName = "FlowDayPurchase"
    let pluginMethods: [CAPPluginMethod] = [
        "products", "purchase", "finish", "transactions", "manage", "renewal"
    ].map { CAPPluginMethod(name: $0, returnType: CAPPluginReturnPromise) }
    static let productIDs: Set<String> = [
        "zone.mindflow.flowday.plus.monthly",
        "zone.mindflow.flowday.plus.yearly",
        "zone.mindflow.flowday.name"
    ]
    private var updates: Task<Void, Never>?
    private var purchasing = false
    private var managing = false

    private var onSite: Bool {
        guard Bundle.main.bundleIdentifier == "zone.mindflow.flowday",
              let page = bridge?.webView?.url else { return false }
        return page.scheme == "https" && page.host == "flowday.mindflow.zone"
            && (page.port == nil || page.port == 443)
    }

    override func load() {
        updates = Task { @MainActor [weak self] in
            for await result in Transaction.updates {
                guard !Task.isCancelled else { return }
                guard let self, self.onSite,
                      case .verified(let transaction) = result,
                      Self.productIDs.contains(transaction.productID) else { continue }
                self.notifyListeners("transaction", data: Self.payload(result, transaction))
                // The server must accept the signature before JS calls finish().
            }
        }
    }

    deinit { updates?.cancel() }

    private static func payload(_ result: VerificationResult<Transaction>,
                                _ transaction: Transaction) -> [String: Any] {
        ["jws": result.jwsRepresentation, "transactionId": String(transaction.id)]
    }

    private func complete(_ call: CAPPluginCall, _ data: [String: Any]) {
        guard onSite else { call.reject("Purchase unavailable on this site"); return }
        call.resolve(data)
    }

    @objc func products(_ call: CAPPluginCall) {
        Task { @MainActor in
            guard onSite else { call.reject("Purchase unavailable on this site"); return }
            do {
                let items = try await Product.products(for: Self.productIDs)
                complete(call, ["products": items.sorted { $0.id < $1.id }.map {
                    ["id": $0.id, "displayPrice": $0.displayPrice]
                }])
            } catch { call.reject("Products unavailable") }
        }
    }

    @objc func purchase(_ call: CAPPluginCall) {
        Task { @MainActor in
            guard onSite, let id = call.getString("productId"), Self.productIDs.contains(id),
                  let rawToken = call.getString("appAccountToken"),
                  let token = UUID(uuidString: rawToken) else {
                call.reject("Invalid purchase request"); return
            }
            guard !purchasing else { call.reject("Purchase already in progress"); return }
            purchasing = true
            defer { purchasing = false }
            do {
                guard let product = try await Product.products(for: [id]).first, onSite else {
                    call.reject("Product unavailable"); return
                }
                switch try await product.purchase(options: [.appAccountToken(token)]) {
                case .success(let result):
                    guard case .verified(let transaction) = result,
                          transaction.productID == id else {
                        call.reject("Transaction verification failed"); return
                    }
                    var data = Self.payload(result, transaction)
                    data["status"] = "success"
                    complete(call, data)
                case .userCancelled: complete(call, ["status": "canceled"])
                case .pending: complete(call, ["status": "pending"])
                @unknown default: call.reject("Purchase unavailable")
                }
            } catch StoreKitError.userCancelled {
                complete(call, ["status": "canceled"])
            } catch { call.reject("Purchase unavailable") }
        }
    }

    @objc func finish(_ call: CAPPluginCall) {
        Task { @MainActor in
            guard onSite, let rawID = call.getString("transactionId"),
                  let id = UInt64(rawID), String(id) == rawID else {
                call.reject("Invalid transaction ID"); return
            }
            for await result in Transaction.unfinished {
                guard case .verified(let transaction) = result, transaction.id == id,
                      Self.productIDs.contains(transaction.productID) else { continue }
                guard onSite else { call.reject("Purchase unavailable on this site"); return }
                await transaction.finish()
                complete(call, [:])
                return
            }
            // Repeated server acknowledgements are harmless, but still verify the ID.
            for await result in Transaction.all {
                guard case .verified(let transaction) = result, transaction.id == id,
                      Self.productIDs.contains(transaction.productID) else { continue }
                complete(call, [:])
                return
            }
            call.reject("Transaction unavailable")
        }
    }

    @objc func transactions(_ call: CAPPluginCall) {
        Task { @MainActor in
            guard onSite else { call.reject("Purchase unavailable on this site"); return }
            do {
                if call.getBool("restore") == true { try await AppStore.sync() }
                var found: [UInt64: [String: Any]] = [:]
                for await result in Transaction.unfinished {
                    if case .verified(let transaction) = result,
                       Self.productIDs.contains(transaction.productID) {
                        found[transaction.id] = Self.payload(result, transaction)
                    }
                }
                for await result in Transaction.currentEntitlements {
                    if case .verified(let transaction) = result,
                       Self.productIDs.contains(transaction.productID) {
                        found[transaction.id] = Self.payload(result, transaction)
                    }
                }
                complete(call, ["transactions": found.keys.sorted().compactMap { found[$0] }])
            } catch { call.reject("Restore unavailable") }
        }
    }

    @objc func manage(_ call: CAPPluginCall) {
        Task { @MainActor in
            guard onSite, let scene = bridge?.viewController?.view.window?.windowScene else {
                call.reject("Subscription management unavailable"); return
            }
            guard !managing else { call.reject("Subscription management already open"); return }
            managing = true
            defer { managing = false }
            do {
                try await AppStore.showManageSubscriptions(in: scene)
                complete(call, [:])
            } catch { call.reject("Subscription management unavailable") }
        }
    }

    @objc func renewal(_ call: CAPPluginCall) {
        Task { @MainActor in
            guard onSite else { call.reject("Purchase unavailable on this site"); return }
            do {
                var latest: (Date, String)?
                let items = try await Product.products(for: Self.productIDs)
                var groups: Set<String> = []
                for product in items {
                    guard let subscription = product.subscription,
                          groups.insert(subscription.subscriptionGroupID).inserted else { continue }
                    for status in try await subscription.status {
                        guard case .verified(let transaction) = status.transaction,
                              Self.productIDs.contains(transaction.productID),
                              transaction.revocationDate == nil,
                              case .verified(_) = status.renewalInfo else { continue }
                        let date = transaction.expirationDate ?? transaction.purchaseDate
                        if latest == nil || date > latest!.0 {
                            latest = (date, status.renewalInfo.jwsRepresentation)
                        }
                    }
                }
                complete(call, latest.map { ["jws": $0.1] } ?? [:])
            } catch { call.reject("Renewal information unavailable") }
        }
    }
}
