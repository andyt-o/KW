// Sign-in and sign-up form shown to signed-out users; every field and button has a label for VoiceOver.
import SwiftUI
import DesignSystem
import WayfinderCore

struct AuthView: View {
    @State private var model: AuthViewModel
    @Environment(\.palette) private var palette

    init(api: any WayfinderAPI, session: SessionModel) {
        _model = State(initialValue: AuthViewModel(api: api, session: session))
    }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Picker("auth.mode", selection: $model.mode) {
                        Text("auth.sign_in").tag(AuthViewModel.Mode.signIn)
                        Text("auth.sign_up").tag(AuthViewModel.Mode.signUp)
                    }
                    .pickerStyle(.segmented)
                }
                Section {
                    TextField("auth.email", text: $model.email)
                        .textContentType(.emailAddress)
                        .keyboardType(.emailAddress)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .accessibilityLabel(Text("auth.email"))
                    if model.mode == .signUp {
                        TextField("auth.username", text: $model.username)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                            .accessibilityLabel(Text("auth.username"))
                    }
                    SecureField("auth.password", text: $model.password)
                        .textContentType(model.mode == .signUp ? .newPassword : .password)
                        .accessibilityLabel(Text("auth.password"))
                }
                Section {
                    if case .failed(let error) = model.submission {
                        Text(LocalizedStringKey(error.messageKey))
                            .foregroundStyle(palette.danger)
                    }
                    Button {
                        Task { await model.submit() }
                    } label: {
                        Text(actionKey)
                            .frame(maxWidth: .infinity)
                    }
                    .disabled(!model.canSubmit || isLoading)
                    .accessibilityLabel(Text(actionKey))
                }
            }
            .navigationTitle(Text("app.name"))
        }
    }

    private var actionKey: LocalizedStringKey {
        model.mode == .signIn ? "auth.sign_in_action" : "auth.sign_up_action"
    }

    private var isLoading: Bool {
        if case .loading = model.submission { return true }
        return false
    }
}
