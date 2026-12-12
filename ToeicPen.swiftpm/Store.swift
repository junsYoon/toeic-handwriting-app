import SwiftUI
import PencilKit

/// 제출 직후 공유 화면에 넘기는 묶음
struct SubmitOutput: Identifiable {
    let id = UUID()
    let pdfURL: URL
    let jsonURL: URL
    let answers: [SubmitAnswer]
}

/// 앱의 모든 저장 데이터. 전부 앱의 Documents 폴더에 파일로 둔다.
///   tasks/task_YYYY-MM-DD.json      가져온 과제
///   drawings/YYYY-MM-DD.drawing     시험지 손글씨(PencilKit)
///   submit/submit_YYYY-MM-DD.pdf|json  제출물
///   results/result_YYYY-MM-DD.pdf|json 돌려받은 결과
///   state.json                      공부 체크·제출 여부
final class AppStore: ObservableObject {
    @Published private(set) var tasks: [TaskFile] = []
    @Published private(set) var states: [String: DayState] = [:]
    @Published private(set) var results: [String: ResultFile] = [:]
    /// 가져오기 결과 등 사용자에게 보여줄 안내
    @Published var notice: String?

    private let fm = FileManager.default
    private var layoutCache: [String: ExamLayout] = [:]

    init() {
        for dir in [tasksDir, drawingsDir, submitDir, resultsDir] {
            try? fm.createDirectory(at: dir, withIntermediateDirectories: true)
        }
        loadAll()
        if tasks.isEmpty {
            seedSample()
        }
    }

    // MARK: 경로

    private var root: URL {
        return fm.urls(for: .documentDirectory, in: .userDomainMask)[0]
    }
    private var tasksDir: URL { root.appendingPathComponent("tasks", isDirectory: true) }
    private var drawingsDir: URL { root.appendingPathComponent("drawings", isDirectory: true) }
    private var submitDir: URL { root.appendingPathComponent("submit", isDirectory: true) }
    private var resultsDir: URL { root.appendingPathComponent("results", isDirectory: true) }
    private var stateURL: URL { root.appendingPathComponent("state.json") }

    private func taskURL(_ date: String) -> URL { tasksDir.appendingPathComponent("task_\(date).json") }
    private func drawingURL(_ date: String) -> URL { drawingsDir.appendingPathComponent("\(date).drawing") }
    func submitPDFURL(_ date: String) -> URL { submitDir.appendingPathComponent("submit_\(date).pdf") }
    func submitJSONURL(_ date: String) -> URL { submitDir.appendingPathComponent("submit_\(date).json") }
    private func resultJSONURL(_ date: String) -> URL { resultsDir.appendingPathComponent("result_\(date).json") }
    private func resultPDFURL(_ date: String) -> URL { resultsDir.appendingPathComponent("result_\(date).pdf") }

    // MARK: 불러오기

    private func loadAll() {
        var loaded: [TaskFile] = []
        let taskFiles = (try? fm.contentsOfDirectory(at: tasksDir, includingPropertiesForKeys: nil)) ?? []
        for url in taskFiles where url.pathExtension.lowercased() == "json" {
            if let data = try? Data(contentsOf: url),
               let task = try? JSONDecoder().decode(TaskFile.self, from: data) {
                loaded.append(task)
            }
        }
        tasks = loaded.sorted { $0.date < $1.date }

        var loadedResults: [String: ResultFile] = [:]
        let resultFiles = (try? fm.contentsOfDirectory(at: resultsDir, includingPropertiesForKeys: nil)) ?? []
        for url in resultFiles where url.pathExtension.lowercased() == "json" {
            if let data = try? Data(contentsOf: url),
               let result = try? JSONDecoder().decode(ResultFile.self, from: data) {
                loadedResults[result.date] = result
            }
        }
        results = loadedResults

        if let data = try? Data(contentsOf: stateURL),
           let decoded = try? JSONDecoder().decode([String: DayState].self, from: data) {
            states = decoded
        }
    }

    private func seedSample() {
        let data = SampleTask.data
        guard let task = try? JSONDecoder().decode(TaskFile.self, from: data) else { return }
        try? data.write(to: taskURL(task.date), options: .atomic)
        tasks = [task]
    }

    private func saveStates() {
        if let data = try? JSONEncoder().encode(states) {
            try? data.write(to: stateURL, options: .atomic)
        }
    }

    // MARK: 과제

    /// 홈에 보여줄 과제: 오늘 날짜 것이 있으면 그것, 없으면 가장 최근 것.
    var currentTask: TaskFile? {
        let today = DayFormat.today
        if let exact = tasks.first(where: { $0.date == today }) {
            return exact
        }
        if let past = tasks.last(where: { $0.date <= today }) {
            return past
        }
        return tasks.first
    }

    func task(for date: String) -> TaskFile? {
        return tasks.first(where: { $0.date == date })
    }

    /// Day 번호: 과제 파일에 day가 있으면 그 값, 없으면 가져온 과제를 날짜순으로 센 순서.
    func dayNumber(for date: String) -> Int {
        if let task = self.task(for: date), let day = task.day {
            return day
        }
        if let index = tasks.firstIndex(where: { $0.date == date }) {
            return index + 1
        }
        return tasks.filter { $0.date < date }.count + 1
    }

    /// "Day 1 · 2026.12.12 (토)"
    func title(for date: String) -> String {
        return DayFormat.title(day: dayNumber(for: date), date: date)
    }

    func layout(for task: TaskFile) -> ExamLayout {
        if let cached = layoutCache[task.date] {
            return cached
        }
        let layout = ExamLayout(task: task, title: title(for: task.date))
        layoutCache[task.date] = layout
        return layout
    }

    // MARK: 공부 진행

    func isStudied(_ section: StudySection, date: String) -> Bool {
        return states[date]?.studied.contains(section.rawValue) ?? false
    }

    func setStudied(_ section: StudySection, date: String, done: Bool) {
        var state = states[date] ?? DayState()
        state.studied.removeAll { $0 == section.rawValue }
        if done {
            state.studied.append(section.rawValue)
        }
        states[date] = state
        saveStates()
    }

    /// 그날 과제에 들어 있는 섹션(항목이 0개인 섹션은 건너뛴다)
    func sections(of task: TaskFile) -> [StudySection] {
        return StudySection.allCases.filter { $0.count(in: task) > 0 }
    }

    func studiedCount(of task: TaskFile) -> Int {
        return sections(of: task).filter { isStudied($0, date: task.date) }.count
    }

    func isStudyComplete(_ task: TaskFile) -> Bool {
        return studiedCount(of: task) == sections(of: task).count
    }

    func isSubmitted(_ date: String) -> Bool {
        return states[date]?.submitted ?? false
    }

    // MARK: 손글씨

    func loadDrawing(date: String) -> PKDrawing {
        if let data = try? Data(contentsOf: drawingURL(date)),
           let drawing = try? PKDrawing(data: data) {
            return drawing
        }
        return PKDrawing()
    }

    func saveDrawing(_ drawing: PKDrawing, date: String) {
        let data = drawing.dataRepresentation()
        try? data.write(to: drawingURL(date), options: .atomic)
    }

    // MARK: 제출

    func saveSubmission(task: TaskFile, layout: ExamLayout, answers: [SubmitAnswer], pdf: Data) -> SubmitOutput? {
        let date = task.date
        let file = SubmitFile(
            date: date,
            day: dayNumber(for: date),
            pageSize: [Double(Paper.size.width), Double(Paper.size.height)],
            pageCount: layout.pageCount,
            coord: "box = [x, y, w, h] in pt, origin at top-left of each page, page starts at 1",
            answers: answers
        )
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.prettyPrinted, .withoutEscapingSlashes]
        guard let json = try? encoder.encode(file) else { return nil }

        let pdfURL = submitPDFURL(date)
        let jsonURL = submitJSONURL(date)
        do {
            try pdf.write(to: pdfURL, options: .atomic)
            try json.write(to: jsonURL, options: .atomic)
        } catch {
            return nil
        }

        var state = states[date] ?? DayState()
        state.submitted = true
        states[date] = state
        saveStates()

        return SubmitOutput(pdfURL: pdfURL, jsonURL: jsonURL, answers: answers)
    }

    func hasSubmission(_ date: String) -> Bool {
        return fm.fileExists(atPath: submitPDFURL(date).path)
    }

    func loadSubmission(_ date: String) -> SubmitFile? {
        guard let data = try? Data(contentsOf: submitJSONURL(date)) else { return nil }
        return try? JSONDecoder().decode(SubmitFile.self, from: data)
    }

    /// id → 인식된 답
    func recognizedMap(_ date: String) -> [String: String] {
        var map: [String: String] = [:]
        for answer in loadSubmission(date)?.answers ?? [] {
            map[answer.id] = answer.recognized
        }
        return map
    }

    // MARK: 결과

    func result(for date: String) -> ResultFile? {
        return results[date]
    }

    var latestResult: ResultFile? {
        return results.values.sorted { $0.date < $1.date }.last
    }

    func hasImportedResultPDF(_ date: String) -> Bool {
        return fm.fileExists(atPath: resultPDFURL(date).path)
    }

    /// 유형별 정답 수 (그날 과제가 앱에 있을 때만)
    func sectionScores(for date: String) -> [SectionScore] {
        guard let task = self.task(for: date), let result = results[date] else { return [] }
        let wrongIDs = Set(result.wrong.map { $0.id })
        var scores: [SectionScore] = []
        for type in [QuestionType.wordWrite, .grammarChoice, .sentence] {
            let questions = task.test.filter { $0.type == type }
            if questions.isEmpty { continue }
            let wrong = questions.filter { wrongIDs.contains($0.id) }.count
            scores.append(SectionScore(type: type, correct: questions.count - wrong, total: questions.count))
        }
        return scores
    }

    /// 보여줄 피드백 PDF.
    /// 가져온 result PDF가 있으면 그것, 없으면 결과 JSON과 내 손글씨로 앱이 직접 만든다.
    func feedbackPDFURL(for date: String) -> URL? {
        let imported = resultPDFURL(date)
        if fm.fileExists(atPath: imported.path) {
            return imported
        }
        guard let task = self.task(for: date), let result = results[date] else { return nil }
        let data = ExamPDF.make(layout: layout(for: task),
                                drawing: loadDrawing(date: date),
                                result: result,
                                recognized: recognizedMap(date))
        let url = fm.temporaryDirectory.appendingPathComponent("feedback_\(date).pdf")
        do {
            try data.write(to: url, options: .atomic)
            return url
        } catch {
            return nil
        }
    }

    // MARK: 파일 가져오기 (과제 JSON, 결과 JSON, 결과 PDF)

    func importFiles(_ urls: [URL]) {
        var messages: [String] = []
        var pendingPDFs: [(name: String, data: Data)] = []
        var batchResultDate: String?

        for url in urls {
            let name = url.lastPathComponent
            guard let data = readData(url) else {
                messages.append("읽지 못했어요: \(name)")
                continue
            }
            if data.starts(with: Array("%PDF".utf8)) {
                pendingPDFs.append((name, data))
                continue
            }
            if let task = try? JSONDecoder().decode(TaskFile.self, from: data) {
                guard DayFormat.parse(task.date) != nil else {
                    messages.append("날짜 형식이 달라요(YYYY-MM-DD): \(name)")
                    continue
                }
                try? data.write(to: taskURL(task.date), options: .atomic)
                layoutCache[task.date] = nil
                tasks.removeAll { $0.date == task.date }
                tasks.append(task)
                tasks.sort { $0.date < $1.date }
                layoutCache.removeAll()
                messages.append("과제를 가져왔어요: \(title(for: task.date))")
            } else if let result = try? JSONDecoder().decode(ResultFile.self, from: data) {
                try? data.write(to: resultJSONURL(result.date), options: .atomic)
                results[result.date] = result
                batchResultDate = result.date
                messages.append("결과를 저장했어요: \(title(for: result.date)) · \(result.score)/\(result.total)")
            } else {
                messages.append("과제나 결과 파일이 아니에요: \(name)")
            }
        }

        for pdf in pendingPDFs {
            // 날짜는 파일 이름(result_YYYY-MM-DD.pdf)에서, 없으면 함께 가져온 결과 JSON의 날짜로.
            guard let date = DayFormat.findDate(in: pdf.name) ?? batchResultDate else {
                messages.append("날짜를 알 수 없어요. 파일 이름을 result_YYYY-MM-DD.pdf로 해 주세요: \(pdf.name)")
                continue
            }
            do {
                try pdf.data.write(to: resultPDFURL(date), options: .atomic)
                messages.append("피드백 PDF를 저장했어요: \(title(for: date))")
            } catch {
                messages.append("저장하지 못했어요: \(pdf.name)")
            }
        }

        // PDF만 새로 들어와도 화면이 다시 그려지게 한다.
        objectWillChange.send()
        if !messages.isEmpty {
            // 파일 고르기 창이 완전히 닫힌 뒤에 안내를 띄운다.
            let text = messages.joined(separator: "\n")
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) {
                self.notice = text
            }
        }
    }

    /// 파일 앱(iCloud Drive, 구글 드라이브 등)에서 고른 파일 읽기
    private func readData(_ url: URL) -> Data? {
        let scoped = url.startAccessingSecurityScopedResource()
        defer {
            if scoped {
                url.stopAccessingSecurityScopedResource()
            }
        }
        var result: Data?
        var coordinationError: NSError?
        NSFileCoordinator().coordinate(readingItemAt: url, options: [], error: &coordinationError) { readURL in
            result = try? Data(contentsOf: readURL)
        }
        if result == nil {
            result = try? Data(contentsOf: url)
        }
        return result
    }
}
