package zone.mindflow.flowday;

import android.os.CancellationSignal;
import androidx.core.content.ContextCompat;
import androidx.credentials.Credential;
import androidx.credentials.CredentialManager;
import androidx.credentials.CredentialManagerCallback;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.exceptions.GetCredentialCancellationException;
import androidx.credentials.exceptions.GetCredentialException;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;

@CapacitorPlugin(name = "FlowDayGoogle")
public final class FlowDayGoogle extends Plugin {
    // Google identifies the Android client by package and signing certificate.
    // The token's audience is the existing Flow Day web client.
    private static final String SERVER_ID = "63077910385-dfat6d2jge76go6usg3jh31nr16nund4.apps.googleusercontent.com";
    private CancellationSignal pending;

    private boolean onSite() {
        String page = bridge.getWebView().getUrl();
        return page != null && page.startsWith(bridge.getServerUrl()); // configured HTTPS URL ends in /
    }

    @PluginMethod
    public void signIn(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            String nonce = call.getString("nonce");
            if (nonce == null || nonce.isEmpty() || !onSite() || pending != null) {
                call.reject("Invalid Google sign-in request");
                return;
            }
            try {
                GetSignInWithGoogleOption option = new GetSignInWithGoogleOption.Builder(SERVER_ID)
                    .setNonce(nonce).build();
                GetCredentialRequest request = new GetCredentialRequest.Builder()
                    .addCredentialOption(option).build();
                pending = new CancellationSignal();
                CredentialManager.create(getActivity()).getCredentialAsync(getActivity(), request, pending,
                    ContextCompat.getMainExecutor(getActivity()),
                    new CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
                        @Override
                        public void onResult(GetCredentialResponse response) {
                            pending = null;
                            Credential credential = response.getCredential();
                            if (!onSite() || !GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL.equals(credential.getType())) {
                                call.reject("Unexpected credential");
                                return;
                            }
                            try {
                                String idToken = GoogleIdTokenCredential.createFrom(credential.getData()).getIdToken();
                                call.resolve(new JSObject().put("idToken", idToken));
                            } catch (Exception e) {
                                call.reject("Invalid Google credential");
                            }
                        }

                        @Override
                        public void onError(GetCredentialException error) {
                            pending = null;
                            if (error instanceof GetCredentialCancellationException) {
                                call.resolve(new JSObject().put("canceled", true));
                            } else {
                                call.reject("Google sign-in unavailable");
                            }
                        }
                    });
            } catch (RuntimeException e) {
                pending = null;
                call.reject("Google sign-in unavailable");
            }
        });
    }

    @Override
    protected void handleOnDestroy() {
        if (pending != null) pending.cancel();
    }
}
