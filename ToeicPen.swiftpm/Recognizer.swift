import UIKit
import PencilKit
import Vision

/// 답 칸마다 손글씨를 읽는다.
/// - 단어/영작: 칸 영역의 손글씨만 흰 바탕에 그려 Vision 글자 인식
/// - 객관식: 펜 획이 가장 많이 지나간 보기 줄을 "동그라미 친 답"으로 본다
enum Recognizer {
    static func recognize(layout: ExamLayout, drawing: PKDrawing) -> [SubmitAnswer] {
        let points = inkPoints(of: drawing)
        var answers: [SubmitAnswer] = []

        for box in layout.boxes {
            var recognized = ""
            switch box.type {
            case .grammarChoice:
                recognized = circledChoice(box: box, points: points)
            case .wordWrite, .sentence:
                // 글씨가 칸 위아래로 조금 삐져나가도 읽히게 넉넉히 자른다.
                let base = box.onCanvas(box.rect)
                let crop = CGRect(x: base.minX - 4,
                                  y: base.minY - 8,
                                  width: base.width + 8,
                                  height: base.height + 8 + 10)
                var hasInk = false
                for p in points where crop.contains(p) {
                    hasInk = true
                    break
                }
                if hasInk {
                    recognized = readText(drawing: drawing, crop: crop, twoLines: box.type == .sentence)
                }
            }

            answers.append(SubmitAnswer(
                id: box.id,
                number: box.number,
                type: box.type.rawValue,
                recognized: recognized,
                box: numbers(box.rect),
                page: box.page,
                choices: box.type == .grammarChoice ? box.choiceRects.map { numbers($0) } : nil,
                feedbackBox: numbers(box.feedbackRect)
            ))
        }
        return answers
    }

    static func numbers(_ r: CGRect) -> [Double] {
        func round1(_ v: CGFloat) -> Double {
            return (Double(v) * 10).rounded() / 10
        }
        return [round1(r.minX), round1(r.minY), round1(r.width), round1(r.height)]
    }

    // MARK: 획 → 점

    private static func inkPoints(of drawing: PKDrawing) -> [CGPoint] {
        var points: [CGPoint] = []
        for stroke in drawing.strokes {
            let transform = stroke.transform
            for point in stroke.path.interpolatedPoints(by: .distance(3)) {
                points.append(point.location.applying(transform))
            }
        }
        return points
    }

    // MARK: 객관식

    private static func circledChoice(box: AnswerBox, points: [CGPoint]) -> String {
        var best = -1
        var bestCount = 0
        for (i, row) in box.choiceRects.enumerated() {
            let area = box.onCanvas(row)
            var count = 0
            for p in points where area.contains(p) {
                count += 1
            }
            if count > bestCount {
                bestCount = count
                best = i
            }
        }
        // 점 4개(약 1cm 미만의 흔적)보다 적으면 표시하지 않은 것으로 본다.
        guard best >= 0, bestCount >= 4, best < box.choiceLetters.count else { return "" }
        return box.choiceLetters[best]
    }

    // MARK: 글자 인식 (Vision)

    private static func readText(drawing: PKDrawing, crop: CGRect, twoLines: Bool) -> String {
        let scale: CGFloat = 3
        let padding: CGFloat = 24
        let ink = ExamPDF.inkImage(drawing: drawing, rect: crop, scale: scale)

        let size = CGSize(width: crop.width * scale + padding * 2,
                          height: crop.height * scale + padding * 2)
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        format.opaque = true
        let image = UIGraphicsImageRenderer(size: size, format: format).image { context in
            UIColor.white.setFill()
            context.fill(CGRect(origin: .zero, size: size))
            ink.draw(in: CGRect(x: padding,
                                y: padding,
                                width: crop.width * scale,
                                height: crop.height * scale))
        }
        guard let cgImage = image.cgImage else { return "" }

        let request = VNRecognizeTextRequest()
        request.recognitionLevel = .accurate
        request.recognitionLanguages = ["en-US"]
        // 철자 실수를 그대로 채점해야 하므로 자동 교정을 끈다.
        request.usesLanguageCorrection = false

        let handler = VNImageRequestHandler(cgImage: cgImage, options: [:])
        do {
            try handler.perform([request])
        } catch {
            return ""
        }
        guard let observations = request.results, !observations.isEmpty else { return "" }

        // Vision 좌표는 왼쪽 아래가 원점(0~1).
        var upper: [VNRecognizedTextObservation] = []
        var lower: [VNRecognizedTextObservation] = []
        for obs in observations {
            if twoLines && obs.boundingBox.midY < 0.5 {
                lower.append(obs)
            } else {
                upper.append(obs)
            }
        }
        upper.sort { $0.boundingBox.minX < $1.boundingBox.minX }
        lower.sort { $0.boundingBox.minX < $1.boundingBox.minX }

        var pieces: [String] = []
        for obs in upper + lower {
            if let candidate = obs.topCandidates(1).first {
                pieces.append(candidate.string)
            }
        }
        return pieces.joined(separator: " ").trimmingCharacters(in: .whitespacesAndNewlines)
    }
}
