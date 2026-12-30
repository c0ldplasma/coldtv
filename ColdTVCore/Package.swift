// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "ColdTVCore",
    platforms: [.tvOS(.v18), .macOS(.v15)],
    products: [.library(name: "ColdTVCore", targets: ["ColdTVCore"])],
    targets: [
        .target(name: "ColdTVCore"),
        .testTarget(name: "ColdTVCoreTests", dependencies: ["ColdTVCore"]),
    ]
)
