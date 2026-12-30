import ColdTVCore
import CoreImage.CIFilterBuiltins
import SwiftUI

struct LoginView: View {
    @Environment(Account.self) private var account
    @State private var code: DeviceCode?
    @State private var error: String?
    @State private var attempt = 0

    var body: some View {
        HStack(spacing: 100) {
            VStack(alignment: .leading, spacing: 30) {
                Text("ColdTV").font(.system(size: 90, weight: .bold))
                if let error {
                    Text(error).foregroundStyle(.secondary)
                    Button("Try again") { attempt += 1 }
                } else {
                    Text("Scan the code with your phone, or open **twitch.tv/activate** and enter:")
                        .foregroundStyle(.secondary)
                    Text(code?.userCode ?? "········")
                        .font(.system(size: 80, weight: .semibold, design: .monospaced))
                }
            }
            .frame(width: 760, alignment: .leading)

            if error == nil, let code { QRCode(text: code.verificationURL.absoluteString) }
        }
        .screenBackground()
        .task(id: attempt) {
            code = nil
            error = nil
            do {
                let auth = TwitchAuth()
                let code = try await auth.requestCode()
                self.code = code
                account.logIn(try await auth.waitForLogin(code))
            } catch where !Task.isCancelled {
                self.error = error.text
            } catch {}
        }
    }
}

struct QRCode: View {
    let text: String

    var body: some View {
        if let image {
            Image(uiImage: image).interpolation(.none).resizable().frame(width: 440, height: 440)
                .padding(30).background(.white, in: .rect(cornerRadius: .cornerRadius))
        }
    }

    private var image: UIImage? {
        let filter = CIFilter.qrCodeGenerator()
        filter.message = Data(text.utf8)
        guard let output = filter.outputImage, let image = CIContext().createCGImage(output, from: output.extent) else {
            return nil
        }
        return UIImage(cgImage: image)
    }
}
