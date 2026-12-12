import SwiftUI

@main
struct MyApp: App {
    @StateObject private var store = AppStore()

    var body: some Scene {
        WindowGroup {
            RootView()
                .environmentObject(store)
                .tint(Theme.accent)
                // Info.plist를 고칠 수 없으므로 라이트 모드는 여기서 고정한다.
                .preferredColorScheme(.light)
        }
    }
}

struct RootView: View {
    @EnvironmentObject private var store: AppStore

    private var noticeBinding: Binding<Bool> {
        Binding(
            get: { store.notice != nil },
            set: { if !$0 { store.notice = nil } }
        )
    }

    var body: some View {
        TabView {
            HomeView()
                .tabItem {
                    Label("홈", systemImage: "house")
                }
            HistoryView()
                .tabItem {
                    Label("기록", systemImage: "calendar")
                }
        }
        // 파일 가져오기 결과 안내 (어느 탭에서 가져와도 보이도록 여기에 둔다)
        .alert("알림", isPresented: noticeBinding) {
            Button("확인", role: .cancel) {}
        } message: {
            Text(store.notice ?? "")
        }
    }
}
