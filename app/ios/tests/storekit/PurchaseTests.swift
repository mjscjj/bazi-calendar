import XCTest
import StoreKit
import StoreKitTest
import Capacitor
import WebKit
@testable import StoreKitHarness

private final class SiteWebView: WKWebView {
    var testURL: URL?
    override var url: URL? { testURL ?? super.url }
}

private final class LocalController: CAPBridgeViewController {
    override func webView(with frame: CGRect, configuration: WKWebViewConfiguration) -> WKWebView {
        SiteWebView(frame: frame, configuration: configuration)
    }
    override func viewDidLoad() {} // Tests only: no network requests or production service calls.
    override func instanceDescriptor() -> InstanceDescriptor {
        let descriptor = super.instanceDescriptor()
        descriptor.serverURL = "https://flowday.mindflow.zone/"
        descriptor.loggingBehavior = .none
        return descriptor
    }
}

@available(iOS 17.0, *)
final class PurchaseTests: XCTestCase {
    @MainActor private func invoke(_ plugin: FlowDayPurchase, _ method: String,
                                    _ options: [String: Any] = [:]) async throws -> [String: Any] {
        try await withCheckedThrowingContinuation { continuation in
            let call = CAPPluginCall(callbackId: UUID().uuidString, methodName: method,
                                     options: options, success: { result, _ in
                continuation.resume(returning: result?.data as? [String: Any] ?? [:])
            }, error: { error in
                continuation.resume(throwing: NSError(domain: error?.message ?? "plugin", code: 1))
            })!
            switch method {
            case "products": plugin.products(call)
            case "purchase": plugin.purchase(call)
            case "finish": plugin.finish(call)
            case "transactions": plugin.transactions(call)
            case "renewal": plugin.renewal(call)
            default: XCTFail("Unknown method")
            }
        }
    }

    @MainActor func testAnnualPurchaseWithFreshSession() async throws {
        let config = try XCTUnwrap(Bundle.main.url(forResource: "FlowDay", withExtension: "storekit"))
        let session = try SKTestSession(contentsOf: config)
        session.resetToDefaultState()
        session.clearTransactions()
        session.disableDialogs = true
        defer { session.clearTransactions() }
        XCTAssertTrue(session.allTransactions().isEmpty)

        let controller = LocalController()
        controller.loadViewIfNeeded()
        let bridge = try XCTUnwrap(controller.bridge)
        let plugin = FlowDayPurchase()
        bridge.registerPluginInstance(plugin)
        let web = try XCTUnwrap(controller.webView)
        web.loadHTMLString("<html><title>Annual local purchase</title></html>",
                           baseURL: URL(string: "https://flowday.mindflow.zone/"))
        for _ in 0..<100 {
            if web.url?.host == "flowday.mindflow.zone" && !web.isLoading { break }
            try await Task.sleep(nanoseconds: 50_000_000)
        }
        XCTAssertEqual(web.url?.host, "flowday.mindflow.zone")
        let empty = try await invoke(plugin, "transactions", ["restore": false])["transactions"] as? [[String: String]] ?? []
        XCTAssertTrue(empty.isEmpty)
        let productID = "zone.mindflow.flowday.plus.yearly"
        let products = try await Product.products(for: [productID])
        let product = try XCTUnwrap(products.first)
        XCTAssertEqual(product.displayPrice, "$29.99")
        XCTAssertEqual(product.subscription?.subscriptionPeriod.unit, .year)
        XCTAssertEqual(product.subscription?.subscriptionPeriod.value, 1)
        let token = UUID()
        let purchase = try await invoke(plugin, "purchase", ["productId": productID, "appAccountToken": token.uuidString])
        XCTAssertEqual(purchase["status"] as? String, "success")
        let jws = try XCTUnwrap(purchase["jws"] as? String)
        XCTAssertEqual(jws.split(separator: ".").count, 3)
        let transactionID = try XCTUnwrap(purchase["transactionId"] as? String)
        var unfinished: [Transaction] = []
        for await result in Transaction.unfinished {
            guard case .verified(let transaction) = result else { XCTFail("Unverified annual transaction"); continue }
            unfinished.append(transaction)
        }
        XCTAssertEqual(unfinished.count, 1)
        let transaction = try XCTUnwrap(unfinished.first)
        XCTAssertEqual(String(transaction.id), transactionID)
        XCTAssertEqual(transaction.productID, productID)
        XCTAssertEqual(transaction.appAccountToken, token)
        let expiration = try XCTUnwrap(transaction.expirationDate)
        let days = expiration.timeIntervalSince(transaction.purchaseDate) / 86400
        XCTAssertGreaterThanOrEqual(days, 360)
        XCTAssertLessThanOrEqual(days, 367)
        let scan = try await invoke(plugin, "transactions", ["restore": false])["transactions"] as? [[String: String]] ?? []
        XCTAssertEqual(scan.count, 1)
        XCTAssertEqual(scan.first?["transactionId"], transactionID)
        let scannedJWS = try XCTUnwrap(scan.first?["jws"])
        XCTAssertEqual(scannedJWS.split(separator: ".").count, 3)
        // StoreKit may re-sign a transaction with a new signedDate/device nonce.
        // Compare the transaction facts instead of signature bytes.
        func signedPayload(_ signature: String) throws -> [String: Any] {
            var encoded = String(signature.split(separator: ".")[1])
                .replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
            while encoded.count % 4 != 0 { encoded += "=" }
            let data = try XCTUnwrap(Data(base64Encoded: encoded))
            return try XCTUnwrap(try JSONSerialization.jsonObject(with: data) as? [String: Any])
        }
        let purchaseFacts = try signedPayload(jws)
        let scannedFacts = try signedPayload(scannedJWS)
        for key in ["transactionId", "productId", "appAccountToken", "expiresDate", "price"] {
            XCTAssertEqual(String(describing: scannedFacts[key]), String(describing: purchaseFacts[key]), key)
        }
        XCTAssertEqual(scannedFacts["environment"] as? String, "Xcode")
        XCTAssertEqual(scannedFacts["productId"] as? String, productID)
        let renewal = try await invoke(plugin, "renewal")
        XCTAssertEqual((renewal["jws"] as? String)?.split(separator: ".").count, 3)
        _ = try await invoke(plugin, "finish", ["transactionId": transactionID])
        for await result in Transaction.unfinished {
            if case .verified(let transaction) = result { XCTAssertNotEqual(String(transaction.id), transactionID) }
        }
        let entitlement = try await invoke(plugin, "transactions", ["restore": false])["transactions"] as? [[String: String]] ?? []
        XCTAssertEqual(entitlement.count, 1)
        XCTAssertEqual(entitlement.first?["transactionId"], transactionID)
    }

    @MainActor func testRealLocalStoreKitPurchaseLifecycle() async throws {
        let config = try XCTUnwrap(Bundle.main.url(forResource: "FlowDay", withExtension: "storekit"))
        let session = try SKTestSession(contentsOf: config)
        session.resetToDefaultState()
        session.clearTransactions()
        session.disableDialogs = true
        defer { session.clearTransactions() }
        let controller = LocalController()
        controller.loadViewIfNeeded()
        let bridge = try XCTUnwrap(controller.bridge)
        let plugin = FlowDayPurchase()
        bridge.registerPluginInstance(plugin)
        let web = try XCTUnwrap(controller.webView)
        web.loadHTMLString("<html><title>Local StoreKit Test</title></html>",
                           baseURL: URL(string: "https://flowday.mindflow.zone/"))
        for _ in 0..<100 {
            if web.url?.host == "flowday.mindflow.zone" && !web.isLoading { break }
            try await Task.sleep(nanoseconds: 50_000_000)
        }
        XCTAssertEqual(web.url?.host, "flowday.mindflow.zone")
        let products = try await invoke(plugin, "products")["products"] as? [[String: String]] ?? []
        XCTAssertEqual(Set(products.compactMap { $0["id"] }), FlowDayPurchase.productIDs)
        XCTAssertTrue(products.contains { $0["displayPrice"] == "$4.99" })
        XCTAssertTrue(products.contains { $0["displayPrice"] == "$29.99" })
        XCTAssertTrue(products.contains { $0["displayPrice"] == "$9.99" })
        let emptyRenewal = try await invoke(plugin, "renewal")
        XCTAssertTrue(emptyRenewal.isEmpty)
        let token = UUID()
        var purchasedIDs: [String] = []
        for id in ["zone.mindflow.flowday.plus.monthly", "zone.mindflow.flowday.name"] {
            let purchase = try await invoke(plugin, "purchase", ["productId": id, "appAccountToken": token.uuidString])
            XCTAssertEqual(purchase["status"] as? String, "success")
            let jws = try XCTUnwrap(purchase["jws"] as? String)
            XCTAssertEqual(jws.split(separator: ".").count, 3)
            let transactionID = try XCTUnwrap(purchase["transactionId"] as? String)
            purchasedIDs.append(transactionID)
            var unfinished: [Transaction] = []
            for await result in Transaction.unfinished {
                if case .verified(let transaction) = result { unfinished.append(transaction) }
            }
            let transaction = try XCTUnwrap(unfinished.first { String($0.id) == transactionID })
            XCTAssertEqual(transaction.appAccountToken, token)
            let scan = try await invoke(plugin, "transactions", ["restore": false])["transactions"] as? [[String: String]] ?? []
            XCTAssertEqual(scan.filter { $0["transactionId"] == transactionID }.count, 1)
            _ = try await invoke(plugin, "finish", ["transactionId": transactionID])
            for await result in Transaction.unfinished {
                if case .verified(let transaction) = result { XCTAssertNotEqual(String(transaction.id), transactionID) }
            }
            _ = try await invoke(plugin, "finish", ["transactionId": transactionID]) // idempotent
        }
        let renewal = try await invoke(plugin, "renewal")
        let jws = try XCTUnwrap(renewal["jws"] as? String)
        XCTAssertEqual(jws.split(separator: ".").count, 3)
        try session.disableAutoRenewForTransaction(identifier: UInt(purchasedIDs[0])!)
        try await Task.sleep(nanoseconds: 1_000_000_000) // StoreKitTest propagates renewal changes asynchronously.
        let after = try await invoke(plugin, "renewal")
        let signed = try XCTUnwrap(after["jws"] as? String)
        var encoded = String(signed.split(separator: ".")[1]).replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
        while encoded.count % 4 != 0 { encoded += "=" }
        let payload = try XCTUnwrap(try JSONSerialization.jsonObject(with: XCTUnwrap(Data(base64Encoded: encoded))) as? [String: Any])
        XCTAssertEqual(payload["autoRenewStatus"] as? Int, 0)
        let restored = try await invoke(plugin, "transactions", ["restore": false])["transactions"] as? [[String: String]] ?? []
        XCTAssertEqual(Set(restored.compactMap { $0["transactionId"] }), Set(purchasedIDs))

        session.clearTransactions()
        let update = expectation(description: "verified Transaction.updates event")
        let listener = CAPPluginCall(callbackId: "update", methodName: "addListener", options: ["eventName": "transaction"], success: { result, _ in
            if let data = result?.data, data["jws"] is String, data["transactionId"] is String { update.fulfill() }
        }, error: { _ in XCTFail("Listener error") })!
        plugin.addListener(listener)
        try await session.buyProduct(identifier: "zone.mindflow.flowday.name")
        await fulfillment(of: [update], timeout: 15)
        plugin.removeEventListener("transaction", listener: listener)

        session.clearTransactions()
        try await session.setSimulatedError(.generic(.userCancelled), forAPI: .purchase)
        let canceled = try await invoke(plugin, "purchase", ["productId": "zone.mindflow.flowday.name", "appAccountToken": token.uuidString])
        XCTAssertEqual(canceled["status"] as? String, "canceled")
        try await session.setSimulatedError(nil, forAPI: .purchase)
        try await session.setSimulatedError(.verification(.invalidSignature), forAPI: .verification)
        do {
            _ = try await invoke(plugin, "purchase", ["productId": "zone.mindflow.flowday.name", "appAccountToken": token.uuidString])
            XCTFail("Unverified transaction accepted")
        } catch {}
        let unverifiedScan = try await invoke(plugin, "transactions", ["restore": false])["transactions"] as? [[String: String]] ?? []
        XCTAssertTrue(unverifiedScan.isEmpty)
        try await session.setSimulatedError(nil, forAPI: .verification)
        session.clearTransactions()
        session.askToBuyEnabled = true
        let pending = try await invoke(plugin, "purchase", ["productId": "zone.mindflow.flowday.name", "appAccountToken": token.uuidString])
        XCTAssertEqual(pending["status"] as? String, "pending")

        web.loadHTMLString("<html></html>", baseURL: URL(string: "https://flowday-sg.mindflow.zone/"))
        for _ in 0..<100 {
            if web.url?.host == "flowday-sg.mindflow.zone" && !web.isLoading { break }
            try await Task.sleep(nanoseconds: 50_000_000)
        }
        (web as? SiteWebView)?.testURL = URL(string: "https://flowday-sg.mindflow.zone/")
        do { _ = try await invoke(plugin, "products"); XCTFail("Untrusted site accepted") } catch {}
    }
}
