import SwiftUI

@main
struct ColdTVApp: App {
    @State private var account = Account()

    var body: some Scene {
        WindowGroup {
            Group {
                if let api = account.api {
                    HomeView(api: api).id(ObjectIdentifier(api))
                } else {
                    LoginView()
                }
            }
            .environment(account)
            .preferredColorScheme(.dark)
            .tint(.accent)
            .buttonBorderShape(.capsule)
        }
    }
}
