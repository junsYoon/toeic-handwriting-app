import UIKit

// MARK: - 종이 규격

enum Paper {
    /// A4 세로, pt
    static let size = CGSize(width: 595, height: 842)
    static let left: CGFloat = 50
    static let right: CGFloat = 50
    static let top: CGFloat = 54
    static let bottom: CGFloat = 62
    static var contentWidth: CGFloat { size.width - left - right }

    static let paperColor = UIColor(hex: 0xFBF7EE)
    static let ink = UIColor(hex: 0x111111)
    static let rule = UIColor(white: 0.74, alpha: 1.0)
    static let feedbackRed = UIColor(hex: 0xC0392B)
}

// MARK: - 배치 결과

/// 답 칸 하나. 좌표는 모두 "그 쪽의 왼쪽 위가 원점"인 pt.
struct AnswerBox {
    let id: String
    let type: QuestionType
    /// 시험지에 인쇄된 번호
    let number: Int
    /// 1부터 시작하는 쪽 번호
    let page: Int
    let rect: CGRect
    /// 객관식: 보기 줄마다의 영역
    let choiceRects: [CGRect]
    /// 객관식: 보기 글자(A, B, C, D)
    let choiceLetters: [String]
    /// 답 칸 바로 아래 피드백 여백
    let feedbackRect: CGRect
    let prompt: String
    let answer: String

    /// 캔버스(모든 쪽을 세로로 이어 붙인 좌표)에서의 위치로 옮긴다.
    func onCanvas(_ r: CGRect) -> CGRect {
        return r.offsetBy(dx: 0, dy: CGFloat(page - 1) * Paper.size.height)
    }
}

struct ExamText {
    let string: NSAttributedString
    let rect: CGRect
}

struct ExamPage {
    var texts: [ExamText] = []
    /// 답 칸 밑줄(1pt 연회색)
    var rules: [CGRect] = []
}

// MARK: - 날짜로 고정되는 난수 (같은 과제는 언제 열어도 같은 순서)

struct SeededGenerator: RandomNumberGenerator {
    private var state: UInt64

    init(seed: UInt64) {
        state = seed == 0 ? 0x9E3779B97F4A7C15 : seed
    }

    mutating func next() -> UInt64 {
        state = state &+ 0x9E3779B97F4A7C15
        var z = state
        z = (z ^ (z >> 30)) &* 0xBF58476D1CE4E5B9
        z = (z ^ (z >> 27)) &* 0x94D049BB133111EB
        return z ^ (z >> 31)
    }

    static func seed(from text: String) -> UInt64 {
        var hash: UInt64 = 0xCBF29CE484222325
        for byte in text.utf8 {
            hash ^= UInt64(byte)
            hash = hash &* 0x100000001B3
        }
        return hash
    }
}

// MARK: - 시험지 배치

/// 과제의 test 배열을 A4 여러 장에 배치한다.
/// 화면 표시, PDF 생성, 글자 인식, 피드백이 모두 이 배치 하나를 쓴다.
final class ExamLayout {
    let date: String
    let title: String
    private(set) var pages: [ExamPage] = [ExamPage()]
    private(set) var boxes: [AnswerBox] = []
    /// 마지막 쪽 끝의 "제출" 버튼 자리(마지막 쪽 좌표)
    private(set) var submitRect: CGRect = .zero

    private var y: CGFloat = Paper.top
    private var number: Int = 1

    private static let indent: CGFloat = 36
    private static let wordLine: CGFloat = 36
    private static let sentenceLine: CGFloat = 36

    init(task: TaskFile, title: String) {
        self.date = task.date
        self.title = title
        build(task: task)
    }

    var pageCount: Int { pages.count }

    func box(id: String) -> AnswerBox? {
        return boxes.first(where: { $0.id == id })
    }

    // MARK: 글자 만들기

    static func attributed(_ text: String,
                           size: CGFloat,
                           weight: UIFont.Weight,
                           lineSpacing: CGFloat = 5,
                           color: UIColor = Paper.ink,
                           alignment: NSTextAlignment = .left) -> NSAttributedString {
        let style = NSMutableParagraphStyle()
        style.lineSpacing = lineSpacing
        style.alignment = alignment
        style.lineBreakMode = .byWordWrapping
        let attrs: [NSAttributedString.Key: Any] = [
            .font: UIFont.systemFont(ofSize: size, weight: weight),
            .foregroundColor: color,
            .paragraphStyle: style
        ]
        return NSAttributedString(string: text, attributes: attrs)
    }

    static func height(of string: NSAttributedString, width: CGFloat) -> CGFloat {
        let bounds = string.boundingRect(
            with: CGSize(width: width, height: CGFloat.greatestFiniteMagnitude),
            options: [.usesLineFragmentOrigin, .usesFontLeading],
            context: nil
        )
        return ceil(bounds.height)
    }

    /// "B works" → ("B", "works"). 글자가 없으면 순서대로 A, B, C… 를 붙인다.
    static func splitChoice(_ raw: String, index: Int) -> (letter: String, body: String) {
        let letters = ["A", "B", "C", "D", "E", "F"]
        let fallback = index < letters.count ? letters[index] : "\(index + 1)"
        let text = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        let prefixes = ["(\(fallback))", "\(fallback).", "\(fallback))", "\(fallback) ", "\(fallback):"]
        for prefix in prefixes {
            if text.hasPrefix(prefix) {
                let rest = String(text.dropFirst(prefix.count))
                return (fallback, rest.trimmingCharacters(in: .whitespacesAndNewlines))
            }
        }
        return (fallback, text)
    }

    // MARK: 배치

    private var pageIndex: Int { pages.count - 1 }
    private var limit: CGFloat { Paper.size.height - Paper.bottom }

    private func newPage() {
        pages.append(ExamPage())
        y = Paper.top
    }

    private func ensure(_ height: CGFloat) {
        if y + height > limit {
            newPage()
        }
    }

    private func place(_ string: NSAttributedString, x: CGFloat, y: CGFloat, width: CGFloat, height: CGFloat) {
        let rect = CGRect(x: x, y: y, width: width, height: height + 2)
        pages[pageIndex].texts.append(ExamText(string: string, rect: rect))
    }

    private func rule(x: CGFloat, y: CGFloat, width: CGFloat) {
        pages[pageIndex].rules.append(CGRect(x: x, y: y, width: width, height: 1))
    }

    private func build(task: TaskFile) {
        // 머리글 (첫 쪽만)
        let head = ExamLayout.attributed("TOEIC Daily Test", size: 22, weight: .bold)
        let headH = ExamLayout.height(of: head, width: Paper.contentWidth)
        place(head, x: Paper.left, y: y, width: Paper.contentWidth, height: headH)
        y += headH + 4
        let sub = ExamLayout.attributed(title, size: 14, weight: .regular)
        let subH = ExamLayout.height(of: sub, width: Paper.contentWidth)
        place(sub, x: Paper.left, y: y, width: Paper.contentWidth, height: subH)
        y += subH + 26

        // 유형별로 나눈 뒤, 날짜로 고정된 난수로 섞는다.
        // 전날 오답(review)은 따로 표시하지 않고 같은 유형 사이에 섞여 들어간다.
        var wordRNG = SeededGenerator(seed: SeededGenerator.seed(from: task.date + "#words"))
        var mixedRNG = SeededGenerator(seed: SeededGenerator.seed(from: task.date + "#mixed"))
        let words = ExamLayout.shuffle(task.test.filter { $0.type == .wordWrite }, using: &wordRNG)
        let mixed = ExamLayout.shuffle(task.test.filter { $0.type != .wordWrite }, using: &mixedRNG)

        var part = 1
        if !words.isEmpty {
            partHeader("Part \(part). Words (단어)",
                       instruction: "Write the word in English. (영어 단어를 쓰세요)")
            part += 1
            for q in words {
                addQuestion(q, instruction: nil)
            }
        }
        if !mixed.isEmpty {
            partHeader("Part \(part). Grammar & Sentences (문법·문장)",
                       instruction: "Follow the instruction above each question. (문제마다 위의 지시문을 따르세요)")
            for q in mixed {
                let instruction: String
                if q.type == .grammarChoice {
                    instruction = "Circle the correct answer. (알맞은 답에 동그라미)"
                } else {
                    instruction = "Translate into English. (영어로 옮기세요)"
                }
                addQuestion(q, instruction: instruction)
            }
        }

        // 제출 버튼 자리: 마지막 쪽 끝
        ensure(84)
        let w: CGFloat = 190
        submitRect = CGRect(x: (Paper.size.width - w) / 2, y: y + 22, width: w, height: 46)
    }

    /// 직접 구현한 피셔-예이츠 섞기. 같은 날짜면 언제나 같은 순서가 나온다.
    private static func shuffle(_ items: [TestQuestion], using rng: inout SeededGenerator) -> [TestQuestion] {
        var result = items
        guard result.count > 1 else { return result }
        var i = result.count - 1
        while i > 0 {
            let j = Int(rng.next() % UInt64(i + 1))
            if i != j {
                result.swapAt(i, j)
            }
            i -= 1
        }
        return result
    }

    private func partHeader(_ text: String, instruction: String) {
        let head = ExamLayout.attributed(text, size: 16, weight: .bold)
        let headH = ExamLayout.height(of: head, width: Paper.contentWidth)
        let inst = ExamLayout.attributed(instruction, size: 13, weight: .regular)
        let instH = ExamLayout.height(of: inst, width: Paper.contentWidth)
        // 제목만 쪽 끝에 홀로 남지 않도록 문제 하나 들어갈 자리까지 확인한다.
        if y > Paper.top + 1 {
            y += 8
        }
        ensure(headH + instH + 26 + 150)
        place(head, x: Paper.left, y: y, width: Paper.contentWidth, height: headH)
        y += headH + 5
        place(inst, x: Paper.left, y: y, width: Paper.contentWidth, height: instH)
        y += instH + 22
    }

    private func addQuestion(_ q: TestQuestion, instruction: String?) {
        let x0 = Paper.left
        let textX = x0 + ExamLayout.indent
        let textW = Paper.contentWidth - ExamLayout.indent

        let inst: NSAttributedString? = instruction.map {
            ExamLayout.attributed($0, size: 12, weight: .regular)
        }
        let instH: CGFloat = inst.map { ExamLayout.height(of: $0, width: textW) + 4 } ?? 0

        let prompt = ExamLayout.attributed(q.prompt, size: 18, weight: .semibold, lineSpacing: 6)
        let promptH = ExamLayout.height(of: prompt, width: textW)
        let num = ExamLayout.attributed("\(number).", size: 18, weight: .semibold, lineSpacing: 6)

        // 보기(객관식) 미리 재기
        let choiceX = textX + 36
        let choiceW = textW - 36
        var choiceParts: [(letter: String, text: NSAttributedString, height: CGFloat)] = []
        if q.type == .grammarChoice {
            let raw = q.choices ?? []
            for (i, c) in raw.enumerated() {
                let parts = ExamLayout.splitChoice(c, index: i)
                let text = ExamLayout.attributed(parts.body, size: 17, weight: .regular)
                let h = ExamLayout.height(of: text, width: choiceW)
                choiceParts.append((parts.letter, text, h))
            }
        }

        let answerH: CGFloat
        let feedbackH: CGFloat
        switch q.type {
        case .wordWrite:
            answerH = ExamLayout.wordLine
            feedbackH = 22
        case .sentence:
            answerH = ExamLayout.sentenceLine * 2
            feedbackH = 36
        case .grammarChoice:
            var total: CGFloat = 0
            for part in choiceParts {
                total += max(part.height, 22) + 12
            }
            answerH = total
            feedbackH = 24
        }

        let gapAfterPrompt: CGFloat = q.type == .grammarChoice ? 8 : 4
        let blockH = instH + promptH + gapAfterPrompt + answerH + feedbackH + 12
        ensure(blockH)

        if let inst = inst {
            place(inst, x: textX, y: y, width: textW, height: instH - 4)
            y += instH
        }
        place(num, x: x0, y: y, width: ExamLayout.indent, height: promptH)
        place(prompt, x: textX, y: y, width: textW, height: promptH)
        y += promptH + gapAfterPrompt

        let boxRect = CGRect(x: textX, y: y, width: textW, height: answerH)
        var choiceRects: [CGRect] = []
        var letters: [String] = []

        switch q.type {
        case .wordWrite:
            rule(x: textX, y: boxRect.maxY - 1, width: textW)
        case .sentence:
            rule(x: textX, y: y + ExamLayout.sentenceLine - 1, width: textW)
            rule(x: textX, y: boxRect.maxY - 1, width: textW)
        case .grammarChoice:
            var rowY = y
            for part in choiceParts {
                let rowH = max(part.height, 22) + 12
                let letter = ExamLayout.attributed("(\(part.letter))", size: 17, weight: .regular)
                place(letter, x: textX, y: rowY + 6, width: 34, height: 22)
                place(part.text, x: choiceX, y: rowY + 6, width: choiceW, height: part.height)
                choiceRects.append(CGRect(x: textX, y: rowY, width: textW, height: rowH))
                letters.append(part.letter)
                rowY += rowH
            }
        }
        y += answerH

        let feedbackRect = CGRect(x: textX, y: y + 2, width: textW, height: feedbackH - 2)
        y += feedbackH + 12

        boxes.append(AnswerBox(
            id: q.id,
            type: q.type,
            number: number,
            page: pageIndex + 1,
            rect: boxRect,
            choiceRects: choiceRects,
            choiceLetters: letters,
            feedbackRect: feedbackRect,
            prompt: q.prompt,
            answer: q.answer
        ))
        number += 1
    }
}

// MARK: - 그리기

enum ExamRenderer {
    /// 현재 UIKit 그래픽 컨텍스트(왼쪽 위 원점, 1단위 = 1pt)에 한 쪽을 그린다.
    static func drawPage(_ index: Int, layout: ExamLayout, in ctx: CGContext) {
        let full = CGRect(origin: .zero, size: Paper.size)
        ctx.setFillColor(Paper.paperColor.cgColor)
        ctx.fill(full)

        guard index >= 0 && index < layout.pages.count else { return }
        let page = layout.pages[index]

        for text in page.texts {
            text.string.draw(with: text.rect,
                             options: [.usesLineFragmentOrigin, .usesFontLeading],
                             context: nil)
        }

        ctx.setFillColor(Paper.rule.cgColor)
        for r in page.rules {
            ctx.fill(r)
        }

        let footer = ExamLayout.attributed("\(index + 1) / \(layout.pages.count)",
                                           size: 10,
                                           weight: .regular,
                                           alignment: .center)
        footer.draw(with: CGRect(x: Paper.left,
                                 y: Paper.size.height - 40,
                                 width: Paper.contentWidth,
                                 height: 14),
                    options: [.usesLineFragmentOrigin, .usesFontLeading],
                    context: nil)
    }
}
