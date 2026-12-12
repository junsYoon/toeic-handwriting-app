// swift-tools-version: 5.8

// 토익 손글씨 과제 앱 — iPad의 Swift Playgrounds에서 바로 열어 실행하는 앱 프로젝트.

import PackageDescription
import AppleProductTypes

let package = Package(
    name: "ToeicPen",
    platforms: [
        .iOS("16.0")
    ],
    products: [
        .iOSApplication(
            name: "ToeicPen",
            targets: ["AppModule"],
            bundleIdentifier: "com.example.toeicpen",
            displayVersion: "1.0",
            bundleVersion: "1",
            appIcon: .placeholder(icon: .pencil),
            accentColor: .presetColor(.blue),
            supportedDeviceFamilies: [
                .pad,
                .phone
            ],
            supportedInterfaceOrientations: [
                .portrait,
                .landscapeRight,
                .landscapeLeft,
                .portraitUpsideDown(.when(deviceFamilies: [.pad]))
            ]
        )
    ],
    targets: [
        .executableTarget(
            name: "AppModule",
            path: ".",
            resources: [
                .process("Resources")
            ]
        )
    ]
)
