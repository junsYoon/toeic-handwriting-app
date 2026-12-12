import SwiftUI
import PencilKit

/// 시험 한 번의 상태(도구, 저장, 제출)
final class ExamSession: ObservableObject {
    let task: TaskFile
    let layout: ExamLayout
    let initialDrawing: PKDrawing
    let title: String
    private let store: AppStore

    weak var container: ExamContainerView?

    @Published var eraser = false
    @Published var finger = false
    @Published var working = false
    @Published var askConfirm = false
    @Published var output: SubmitOutput?
    @Published var errorMessage: String?

    private var latest: PKDrawing
    private var pendingSave: DispatchWorkItem?

    init(task: TaskFile, store: AppStore) {
        self.task = task
        self.store = store
        self.layout = store.layout(for: task)
        self.title = store.title(for: task.date)
        let drawing = store.loadDrawing(date: task.date)
        self.initialDrawing = drawing
        self.latest = drawing
    }

    /// 쓰는 동안 자동 저장(마지막 획에서 0.8초 뒤)
    func drawingChanged(_ drawing: PKDrawing) {
        latest = drawing
        pendingSave?.cancel()
        let work = DispatchWorkItem { [weak self] in
            self?.saveNow()
        }
        pendingSave = work
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.8, execute: work)
    }

    func saveNow() {
        pendingSave?.cancel()
        pendingSave = nil
        if let current = container?.canvas.drawing {
            latest = current
        }
        store.saveDrawing(latest, date: task.date)
    }

    func undo() {
        container?.undo()
    }

    /// 인식 → 제출 JSON + 합본 PDF 만들기
    func submit() {
        guard !working else { return }
        saveNow()
        working = true

        let drawing = latest
        let layout = self.layout
        let task = self.task
        let store = self.store

        DispatchQueue.global(qos: .userInitiated).async {
            let answers = Recognizer.recognize(layout: layout, drawing: drawing)
            let pdf = ExamPDF.make(layout: layout, drawing: drawing, result: nil, recognized: [:])
            DispatchQueue.main.async {
                self.working = false
                if let out = store.saveSubmission(task: task, layout: layout, answers: answers, pdf: pdf) {
                    self.output = out
                } else {
                    self.errorMessage = "제출 파일을 만들지 못했어요. 저장 공간을 확인한 뒤 다시 시도해 주세요."
                }
            }
        }
    }
}

/// 시험 화면: 시험지 전체 화면 + 펜/지우개. 타이머 없음.
struct ExamView: View {
    @Environment(\.dismiss) private var dismiss
    @StateObject private var session: ExamSession

    init(task: TaskFile, store: AppStore) {
        _session = StateObject(wrappedValue: ExamSession(task: task, store: store))
    }

    private let paperColor = Color(hex: 0xFBF7EE)

    var body: some View {
        VStack(spacing: 0) {
            toolBar
            ExamCanvasView(session: session)
                .ignoresSafeArea(edges: .bottom)
        }
        .background(paperColor.ignoresSafeArea())
        .overlay {
            if session.working {
                ZStack {
                    Color.black.opacity(0.15).ignoresSafeArea()
                    VStack(spacing: 14) {
                        ProgressView()
                        Text("손글씨를 읽는 중…")
                            .font(.system(size: 16, weight: .medium))
                            .foregroundColor(Theme.ink)
                    }
                    .padding(28)
                    .background(Theme.card)
                    .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                }
            }
        }
        .alert("제출할까요?", isPresented: $session.askConfirm) {
            Button("제출") {
                session.submit()
            }
            Button("계속 쓰기", role: .cancel) {}
        } message: {
            Text("손글씨를 읽어 제출 파일(PDF + JSON)을 만듭니다. 제출한 뒤에도 고쳐서 다시 제출할 수 있어요.")
        }
        .alert("오류", isPresented: errorBinding) {
            Button("확인", role: .cancel) {}
        } message: {
            Text(session.errorMessage ?? "")
        }
        .sheet(item: $session.output) { output in
            SubmitDoneView(title: session.title, output: output) {
                // 시트를 먼저 닫고, 닫히는 애니메이션이 끝난 뒤 시험 화면을 닫는다.
                session.output = nil
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) {
                    dismiss()
                }
            }
        }
        .onDisappear {
            session.saveNow()
        }
        .preferredColorScheme(.light)
    }

    private var errorBinding: Binding<Bool> {
        Binding(
            get: { session.errorMessage != nil },
            set: { if !$0 { session.errorMessage = nil } }
        )
    }

    private var toolBar: some View {
        HStack(spacing: 18) {
            Button {
                session.saveNow()
                dismiss()
            } label: {
                Label("닫기", systemImage: "xmark")
                    .font(.system(size: 16, weight: .medium))
            }

            Text(session.title)
                .font(.system(size: 15, weight: .medium))
                .foregroundColor(Theme.sub)
                .lineLimit(1)

            Spacer()

            Toggle(isOn: $session.finger) {
                Text("손가락으로 쓰기")
                    .font(.system(size: 14))
                    .foregroundColor(Theme.sub)
            }
            .toggleStyle(.switch)
            .fixedSize()

            toolButton(title: "펜", icon: "pencil.tip", selected: !session.eraser) {
                session.eraser = false
            }
            toolButton(title: "지우개", icon: "eraser", selected: session.eraser) {
                session.eraser = true
            }
            Button {
                session.undo()
            } label: {
                Image(systemName: "arrow.uturn.backward")
                    .font(.system(size: 18, weight: .medium))
                    .frame(width: 40, height: 36)
            }
        }
        .padding(.horizontal, 20)
        .padding(.vertical, 8)
        .background(paperColor)
    }

    private func toolButton(title: String, icon: String, selected: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 6) {
                Image(systemName: icon)
                Text(title)
            }
            .font(.system(size: 15, weight: .semibold))
            .foregroundColor(selected ? .white : Theme.accent)
            .padding(.horizontal, 14)
            .frame(height: 36)
            .background(selected ? Theme.accent : Color.clear)
            .clipShape(Capsule())
            .overlay(Capsule().stroke(Theme.accent, lineWidth: selected ? 0 : 1.2))
        }
    }
}

/// 제출 파일이 만들어진 뒤: 읽힌 답을 확인하고 공유 시트로 보낸다.
struct SubmitDoneView: View {
    let title: String
    let output: SubmitOutput
    let onClose: () -> Void

    @State private var sharing = false

    private var blankCount: Int {
        return output.answers.filter { $0.recognized.isEmpty }.count
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 18) {
                    Card {
                        Text(title)
                            .font(.system(size: 20, weight: .bold))
                            .foregroundColor(Theme.ink)
                        Text("제출 파일 2개가 준비됐어요. 아래 버튼으로 메일(또는 드라이브)에 보내세요.")
                            .font(.system(size: 16))
                            .foregroundColor(Theme.sub)
                        VStack(alignment: .leading, spacing: 4) {
                            Text(output.pdfURL.lastPathComponent)
                            Text(output.jsonURL.lastPathComponent)
                        }
                        .font(.system(size: 15, weight: .medium).monospaced())
                        .foregroundColor(Theme.ink)

                        Button {
                            sharing = true
                        } label: {
                            Label("메일·공유로 보내기", systemImage: "square.and.arrow.up")
                        }
                        .buttonStyle(PrimaryButtonStyle())
                    }

                    Card {
                        Text("앱이 읽은 내 답")
                            .font(.system(size: 18, weight: .bold))
                            .foregroundColor(Theme.ink)
                        Text(blankCount == 0
                             ? "모든 칸에서 글씨를 읽었어요. 채점은 PDF의 손글씨도 함께 보고 하므로, 잘못 읽힌 글자가 있어도 괜찮아요."
                             : "빈 칸으로 읽힌 문제가 \(blankCount)개 있어요. 채점은 PDF의 손글씨도 함께 보고 하므로, 썼는데 비어 보여도 괜찮아요.")
                            .font(.system(size: 15))
                            .foregroundColor(Theme.sub)

                        ForEach(output.answers.sorted { $0.number < $1.number }, id: \.id) { answer in
                            HStack(alignment: .firstTextBaseline, spacing: 12) {
                                Text("\(answer.number).")
                                    .font(.system(size: 16, weight: .semibold).monospacedDigit())
                                    .foregroundColor(Theme.sub)
                                    .frame(width: 34, alignment: .trailing)
                                Text(answer.recognized.isEmpty ? "(빈 칸)" : answer.recognized)
                                    .font(.system(size: 17))
                                    .foregroundColor(answer.recognized.isEmpty ? Theme.sub : Theme.ink)
                                Spacer(minLength: 0)
                            }
                        }
                    }
                }
                .padding(24)
                .frame(maxWidth: 720)
                .frame(maxWidth: .infinity)
            }
            .background(Theme.bg.ignoresSafeArea())
            .navigationTitle("제출 준비 완료")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("시험지로 돌아가기") {
                        // 시트만 닫는다(시험지는 그대로).
                        dismissSheet()
                    }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("완료") {
                        onClose()
                    }
                }
            }
            .sheet(isPresented: $sharing) {
                ShareSheet(items: [output.pdfURL, output.jsonURL])
            }
        }
        .preferredColorScheme(.light)
    }

    @Environment(\.dismiss) private var dismissAction

    private func dismissSheet() {
        dismissAction()
    }
}

/// 공유 시트(메일, 파일에 저장, 드라이브 등)
struct ShareSheet: UIViewControllerRepresentable {
    let items: [Any]

    func makeUIViewController(context: Context) -> UIActivityViewController {
        return UIActivityViewController(activityItems: items, applicationActivities: nil)
    }

    func updateUIViewController(_ uiViewController: UIActivityViewController, context: Context) {}
}
