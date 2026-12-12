import Foundation

// MARK: - 과제 JSON (task_YYYY-MM-DD.json)

struct WordItem: Codable, Hashable {
    var en: String
    var ko: String
}

struct SentenceItem: Codable, Hashable {
    var ko: String
    var en: String
}

struct GrammarItem: Codable, Hashable {
    var title: String
    var explain: String
    var examples: [String]

    enum CodingKeys: String, CodingKey {
        case title, explain, examples
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        title = try c.decodeIfPresent(String.self, forKey: .title) ?? ""
        explain = try c.decodeIfPresent(String.self, forKey: .explain) ?? ""
        examples = try c.decodeIfPresent([String].self, forKey: .examples) ?? []
    }
}

struct Study: Codable, Hashable {
    var wordsBasic: [WordItem]
    var wordsNoraengi: [WordItem]
    var sentences: [SentenceItem]
    var grammar: [GrammarItem]

    enum CodingKeys: String, CodingKey {
        case wordsBasic = "words_basic"
        case wordsNoraengi = "words_noraengi"
        case sentences
        case grammar
    }

    init() {
        wordsBasic = []
        wordsNoraengi = []
        sentences = []
        grammar = []
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        wordsBasic = try c.decodeIfPresent([WordItem].self, forKey: .wordsBasic) ?? []
        wordsNoraengi = try c.decodeIfPresent([WordItem].self, forKey: .wordsNoraengi) ?? []
        sentences = try c.decodeIfPresent([SentenceItem].self, forKey: .sentences) ?? []
        grammar = try c.decodeIfPresent([GrammarItem].self, forKey: .grammar) ?? []
    }
}

enum QuestionType: String, Codable {
    case wordWrite = "word_write"
    case sentence = "sentence"
    case grammarChoice = "grammar_choice"

    var label: String {
        switch self {
        case .wordWrite: return "단어"
        case .sentence: return "영작"
        case .grammarChoice: return "문법"
        }
    }
}

struct TestQuestion: Codable, Hashable {
    var id: String
    var type: QuestionType
    var prompt: String
    var choices: [String]?
    var answer: String
    var review: Bool?

    enum CodingKeys: String, CodingKey {
        case id, type, prompt, choices, answer, review
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        type = try c.decode(QuestionType.self, forKey: .type)
        prompt = try c.decodeIfPresent(String.self, forKey: .prompt) ?? ""
        choices = try c.decodeIfPresent([String].self, forKey: .choices)
        answer = try c.decodeIfPresent(String.self, forKey: .answer) ?? ""
        review = try c.decodeIfPresent(Bool.self, forKey: .review)
    }
}

struct TaskFile: Codable, Hashable, Identifiable {
    var date: String
    /// 선택 항목. 없으면 앱이 가져온 과제를 날짜순으로 세어 Day 번호를 붙인다.
    var day: Int?
    var study: Study
    var test: [TestQuestion]

    var id: String { date }

    enum CodingKeys: String, CodingKey {
        case date, day, study, test
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        date = try c.decode(String.self, forKey: .date)
        day = try c.decodeIfPresent(Int.self, forKey: .day)
        study = try c.decodeIfPresent(Study.self, forKey: .study) ?? Study()
        // test는 필수: 결과 JSON을 과제로 잘못 읽지 않게 한다.
        test = try c.decode([TestQuestion].self, forKey: .test)
    }
}

// MARK: - 공부 섹션

enum StudySection: String, CaseIterable, Identifiable {
    case wordsBasic
    case wordsNoraengi
    case sentences
    case grammar

    var id: String { rawValue }

    var title: String {
        switch self {
        case .wordsBasic: return "왕기초 영단어"
        case .wordsNoraengi: return "노랭이"
        case .sentences: return "기초 문장"
        case .grammar: return "기초 문법"
        }
    }

    var shortTitle: String {
        switch self {
        case .wordsBasic: return "왕기초"
        case .wordsNoraengi: return "노랭이"
        case .sentences: return "문장"
        case .grammar: return "문법"
        }
    }

    func count(in task: TaskFile) -> Int {
        switch self {
        case .wordsBasic: return task.study.wordsBasic.count
        case .wordsNoraengi: return task.study.wordsNoraengi.count
        case .sentences: return task.study.sentences.count
        case .grammar: return task.study.grammar.count
        }
    }
}

// MARK: - 앱 안 진행 상태

struct DayState: Codable {
    var studied: [String] = []
    var submitted: Bool = false
}

// MARK: - 제출 JSON (submit_YYYY-MM-DD.json)

struct SubmitAnswer: Codable, Hashable {
    var id: String
    /// 시험지에 인쇄된 문제 번호(1부터)
    var number: Int
    var type: String
    /// Vision이 읽은 글자. 객관식은 동그라미 친 보기 글자(A~D). 비어 있으면 ""
    var recognized: String
    /// 답 칸 [x, y, w, h] — 페이지 왼쪽 위가 원점, 단위 pt
    var box: [Double]
    /// 1부터 시작하는 쪽 번호
    var page: Int
    /// 객관식만: 보기 A~D 각 줄의 [x, y, w, h]
    var choices: [[Double]]?
    /// 피드백을 적을 자리(답 칸 바로 아래 여백) [x, y, w, h]
    var feedbackBox: [Double]

    enum CodingKeys: String, CodingKey {
        case id, number, type, recognized, box, page, choices
        case feedbackBox = "feedback_box"
    }
}

struct SubmitFile: Codable {
    var date: String
    var day: Int
    /// [595, 842] — A4, pt
    var pageSize: [Double]
    var pageCount: Int
    /// 좌표 기준 설명
    var coord: String
    var answers: [SubmitAnswer]

    enum CodingKeys: String, CodingKey {
        case date, day, coord, answers
        case pageSize = "page_size"
        case pageCount = "page_count"
    }
}

// MARK: - 결과 JSON (result_YYYY-MM-DD.json)

struct WrongItem: Codable, Hashable {
    var id: String
    var feedback: String

    enum CodingKeys: String, CodingKey {
        case id, feedback
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        feedback = try c.decodeIfPresent(String.self, forKey: .feedback) ?? ""
    }
}

struct ResultFile: Codable, Hashable {
    var date: String
    var score: Int
    var total: Int
    var wrong: [WrongItem]

    enum CodingKeys: String, CodingKey {
        case date, score, total, wrong
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        date = try c.decode(String.self, forKey: .date)
        score = try c.decode(Int.self, forKey: .score)
        total = try c.decodeIfPresent(Int.self, forKey: .total) ?? 0
        wrong = try c.decodeIfPresent([WrongItem].self, forKey: .wrong) ?? []
    }
}

/// 섹션(유형)별 정답 수
struct SectionScore: Identifiable {
    let type: QuestionType
    let correct: Int
    let total: Int
    var id: String { type.rawValue }
}
