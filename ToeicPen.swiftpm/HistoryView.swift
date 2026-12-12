import SwiftUI
import PDFKit

/// 기록: 달력. 날짜를 누르면 점수, 유형별 정답률, 피드백 PDF.
struct HistoryView: View {
    @EnvironmentObject private var store: AppStore

    /// 보고 있는 달의 1일
    @State private var month: Date = HistoryView.firstOfMonth(Date())
    @State private var selected: String?
    @State private var didSetup = false

    private static func firstOfMonth(_ date: Date) -> Date {
        let cal = DayFormat.calendar
        var comps = cal.dateComponents([.year, .month], from: date)
        comps.day = 1
        comps.hour = 12
        return cal.date(from: comps) ?? date
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 20) {
                    Card {
                        monthHeader
                        weekdayHeader
                        dayGrid
                        legend
                    }

                    if let date = selected {
                        RecordDetail(date: date)
                    } else {
                        Card {
                            Text("날짜를 누르면 그날의 점수와 피드백을 볼 수 있어요.")
                                .font(.system(size: 16))
                                .foregroundColor(Theme.sub)
                        }
                    }

                    ImportButton(title: "결과 파일 가져오기")
                }
                .padding(24)
                .frame(maxWidth: 760)
                .frame(maxWidth: .infinity)
            }
            .background(Theme.bg.ignoresSafeArea())
            .navigationTitle("기록")
            .toolbarBackground(Theme.bg, for: .navigationBar)
        }
        .onAppear {
            guard !didSetup else { return }
            didSetup = true
            // 처음에는 가장 최근 결과(없으면 현재 과제)가 있는 달과 날짜를 보여준다.
            let focus = store.latestResult?.date ?? store.currentTask?.date
            if let focus = focus, let date = DayFormat.parse(focus) {
                month = HistoryView.firstOfMonth(date)
                selected = focus
            }
        }
    }

    // MARK: 달력

    private var monthHeader: some View {
        let comps = DayFormat.calendar.dateComponents([.year, .month], from: month)
        return HStack {
            Button {
                shiftMonth(-1)
            } label: {
                Image(systemName: "chevron.left")
                    .font(.system(size: 18, weight: .semibold))
                    .frame(width: 44, height: 40)
            }
            Spacer()
            Text(String(format: "%04d.%02d", comps.year ?? 0, comps.month ?? 0))
                .font(.system(size: 22, weight: .bold).monospacedDigit())
                .foregroundColor(Theme.ink)
            Spacer()
            Button {
                shiftMonth(1)
            } label: {
                Image(systemName: "chevron.right")
                    .font(.system(size: 18, weight: .semibold))
                    .frame(width: 44, height: 40)
            }
        }
    }

    private func shiftMonth(_ delta: Int) {
        if let next = DayFormat.calendar.date(byAdding: .month, value: delta, to: month) {
            month = HistoryView.firstOfMonth(next)
        }
    }

    private var weekdayHeader: some View {
        HStack(spacing: 0) {
            ForEach(DayFormat.weekdays, id: \.self) { name in
                Text(name)
                    .font(.system(size: 14, weight: .medium))
                    .foregroundColor(Theme.sub)
                    .frame(maxWidth: .infinity)
            }
        }
    }

    /// 달력 칸: 앞쪽 빈 칸은 nil, 날짜 칸은 "YYYY-MM-DD"
    private var cells: [String?] {
        let cal = DayFormat.calendar
        let weekday = cal.component(.weekday, from: month)   // 1 = 일요일
        let dayCount = cal.range(of: .day, in: .month, for: month)?.count ?? 30
        let comps = cal.dateComponents([.year, .month], from: month)
        var result: [String?] = Array(repeating: nil, count: max(0, weekday - 1))
        for day in 1...dayCount {
            result.append(String(format: "%04d-%02d-%02d", comps.year ?? 0, comps.month ?? 0, day))
        }
        while result.count % 7 != 0 {
            result.append(nil)
        }
        return result
    }

    private var dayGrid: some View {
        let columns = Array(repeating: GridItem(.flexible(), spacing: 6), count: 7)
        let items = cells
        return LazyVGrid(columns: columns, spacing: 6) {
            ForEach(0..<items.count, id: \.self) { index in
                if let date = items[index] {
                    dayCell(date)
                } else {
                    Color.clear.frame(height: 62)
                }
            }
        }
    }

    private func dayCell(_ date: String) -> some View {
        let result = store.result(for: date)
        let hasTask = store.task(for: date) != nil
        let isSelected = selected == date
        let isToday = date == DayFormat.today
        let dayNumber = Int(date.suffix(2)) ?? 0

        return Button {
            selected = date
        } label: {
            VStack(spacing: 4) {
                Text("\(dayNumber)")
                    .font(.system(size: 17, weight: isToday ? .bold : .regular).monospacedDigit())
                    .foregroundColor(isSelected ? .white : Theme.ink)
                if let result = result {
                    Text("\(result.score)/\(result.total)")
                        .font(.system(size: 12, weight: .semibold).monospacedDigit())
                        .foregroundColor(isSelected ? .white : Theme.accent)
                } else if hasTask {
                    Circle()
                        .stroke(isSelected ? Color.white : Theme.accent, lineWidth: 1.5)
                        .frame(width: 7, height: 7)
                        .frame(height: 15)
                } else {
                    Color.clear.frame(height: 15)
                }
            }
            .frame(maxWidth: .infinity)
            .frame(height: 62)
            .background(isSelected ? Theme.accent : Color.clear)
            .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 10, style: .continuous)
                    .stroke(isToday && !isSelected ? Theme.accent : Color.clear, lineWidth: 1)
            )
        }
        .buttonStyle(.plain)
    }

    private var legend: some View {
        HStack(spacing: 18) {
            HStack(spacing: 6) {
                Text("26/30")
                    .font(.system(size: 12, weight: .semibold).monospacedDigit())
                    .foregroundColor(Theme.accent)
                Text("결과 있음")
            }
            HStack(spacing: 6) {
                Circle()
                    .stroke(Theme.accent, lineWidth: 1.5)
                    .frame(width: 7, height: 7)
                Text("과제만 있음")
            }
        }
        .font(.system(size: 13))
        .foregroundColor(Theme.sub)
    }
}

// MARK: - 하루 기록 상세

/// 홈의 "자세히 보기"에서 여는 화면
struct RecordDetailScreen: View {
    let date: String

    var body: some View {
        ScrollView {
            RecordDetail(date: date)
                .padding(24)
                .frame(maxWidth: 760)
                .frame(maxWidth: .infinity)
        }
        .background(Theme.bg.ignoresSafeArea())
        .navigationTitle("결과")
        .navigationBarTitleDisplayMode(.inline)
        .toolbarBackground(Theme.bg, for: .navigationBar)
    }
}

struct PDFItem: Identifiable {
    let url: URL
    let title: String
    var id: String { url.path }
}

struct RecordDetail: View {
    @EnvironmentObject private var store: AppStore
    let date: String

    @State private var pdfItem: PDFItem?

    var body: some View {
        let result = store.result(for: date)
        let task = store.task(for: date)

        Card {
            Text(store.title(for: date))
                .font(.system(size: 22, weight: .bold))
                .foregroundColor(Theme.ink)

            if let result = result {
                HStack(alignment: .firstTextBaseline, spacing: 6) {
                    Text("\(result.score)")
                        .font(.system(size: 44, weight: .bold).monospacedDigit())
                        .foregroundColor(Theme.ink)
                    Text("/ \(result.total)")
                        .font(.system(size: 22, weight: .medium).monospacedDigit())
                        .foregroundColor(Theme.sub)
                }

                let scores = store.sectionScores(for: date)
                if !scores.isEmpty {
                    VStack(spacing: 8) {
                        ForEach(scores) { score in
                            RatioBar(label: score.type.label, correct: score.correct, total: score.total)
                        }
                    }
                }
            } else if task != nil {
                Text(store.isSubmitted(date)
                     ? "제출했어요. 결과 파일(result_\(date).json / .pdf)을 가져오면 점수와 피드백이 여기에 나와요."
                     : "아직 제출하지 않은 과제예요.")
                    .font(.system(size: 16))
                    .foregroundColor(Theme.sub)
            } else if !store.hasImportedResultPDF(date) {
                Text("이 날짜에는 기록이 없어요.")
                    .font(.system(size: 16))
                    .foregroundColor(Theme.sub)
            }

            buttons(hasResult: result != nil)

            if let result = result, !result.wrong.isEmpty {
                Divider()
                Text("틀린 문제")
                    .font(.system(size: 17, weight: .bold))
                    .foregroundColor(Theme.ink)
                wrongList(result: result, task: task)
            }
        }
        .fullScreenCover(item: $pdfItem) { item in
            PDFScreen(item: item)
        }
    }

    @ViewBuilder
    private func buttons(hasResult: Bool) -> some View {
        let hasFeedback = store.hasImportedResultPDF(date) || (hasResult && store.task(for: date) != nil)
        let hasSubmit = store.hasSubmission(date)
        if hasFeedback || hasSubmit {
            HStack(spacing: 12) {
                if hasFeedback {
                    Button {
                        if let url = store.feedbackPDFURL(for: date) {
                            pdfItem = PDFItem(url: url, title: "피드백 · " + store.title(for: date))
                        } else {
                            store.notice = "피드백 PDF를 열지 못했어요."
                        }
                    } label: {
                        Label("피드백 PDF 보기", systemImage: "doc.text")
                    }
                    .buttonStyle(PrimaryButtonStyle())
                }
                if hasSubmit {
                    Button {
                        pdfItem = PDFItem(url: store.submitPDFURL(date), title: "제출한 시험지 · " + store.title(for: date))
                    } label: {
                        Text("제출한 시험지")
                    }
                    .buttonStyle(SecondaryButtonStyle())
                }
            }
            if hasFeedback && !store.hasImportedResultPDF(date) {
                Text("result_\(date).pdf를 아직 가져오지 않아서, 결과 JSON으로 앱이 직접 만든 피드백을 보여줘요.")
                    .font(.system(size: 13))
                    .foregroundColor(Theme.sub)
            }
        }
    }

    private func wrongList(result: ResultFile, task: TaskFile?) -> some View {
        let recognized = store.recognizedMap(date)
        let layout = task.map { store.layout(for: $0) }
        return VStack(alignment: .leading, spacing: 14) {
            ForEach(result.wrong, id: \.id) { wrong in
                let box = layout?.box(id: wrong.id)
                VStack(alignment: .leading, spacing: 4) {
                    if let box = box {
                        Text("\(box.number). \(box.prompt)")
                            .font(.system(size: 17, weight: .semibold))
                            .foregroundColor(Theme.ink)
                        Text("내 답: \(displayAnswer(recognized[wrong.id]))    정답: \(box.answer)")
                            .font(.system(size: 15))
                            .foregroundColor(Theme.sub)
                    } else {
                        Text(wrong.id)
                            .font(.system(size: 17, weight: .semibold))
                            .foregroundColor(Theme.ink)
                    }
                    if !wrong.feedback.isEmpty {
                        Text(wrong.feedback)
                            .font(.system(size: 16, weight: .medium))
                            .foregroundColor(Theme.red)
                    }
                }
            }
        }
    }

    private func displayAnswer(_ text: String?) -> String {
        guard let text = text, !text.isEmpty else { return "(빈 칸)" }
        return text
    }
}

// MARK: - PDF 보기 (PDFKit)

struct PDFScreen: View {
    @Environment(\.dismiss) private var dismiss
    let item: PDFItem
    @State private var sharing = false

    var body: some View {
        NavigationStack {
            PDFKitView(url: item.url)
                .ignoresSafeArea(edges: .bottom)
                .navigationTitle(item.title)
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) {
                        Button("닫기") {
                            dismiss()
                        }
                    }
                    ToolbarItem(placement: .primaryAction) {
                        Button {
                            sharing = true
                        } label: {
                            Image(systemName: "square.and.arrow.up")
                        }
                    }
                }
                .sheet(isPresented: $sharing) {
                    ShareSheet(items: [item.url])
                }
        }
        .preferredColorScheme(.light)
    }
}

struct PDFKitView: UIViewRepresentable {
    let url: URL

    func makeUIView(context: Context) -> PDFView {
        let view = PDFView()
        view.displayMode = .singlePageContinuous
        view.displayDirection = .vertical
        view.backgroundColor = UIColor(hex: 0xF6F1E7)
        view.document = PDFDocument(url: url)
        view.autoScales = true
        return view
    }

    func updateUIView(_ uiView: PDFView, context: Context) {}
}
