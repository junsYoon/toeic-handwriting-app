import UIKit
import PencilKit

/// 시험지 PDF를 만든다.
/// - 제출용: 인쇄된 문제 + 손글씨
/// - 피드백용(결과 PDF를 못 받았을 때 앱이 대신 만드는 것): 위에 더해 빨간 피드백
enum ExamPDF {
    static func make(layout: ExamLayout,
                     drawing: PKDrawing,
                     result: ResultFile?,
                     recognized: [String: String]) -> Data {
        let bounds = CGRect(origin: .zero, size: Paper.size)
        let renderer = UIGraphicsPDFRenderer(bounds: bounds, format: UIGraphicsPDFRendererFormat())
        let inkBounds = drawing.bounds
        let hasInk = !drawing.strokes.isEmpty

        return renderer.pdfData { context in
            for index in 0..<layout.pages.count {
                context.beginPage()
                let cg = context.cgContext
                ExamRenderer.drawPage(index, layout: layout, in: cg)

                // 손글씨: 이 쪽에 해당하는 캔버스 영역만 잘라 그린다.
                let pageRect = CGRect(x: 0,
                                      y: CGFloat(index) * Paper.size.height,
                                      width: Paper.size.width,
                                      height: Paper.size.height)
                if hasInk && inkBounds.intersects(pageRect) {
                    let image = inkImage(drawing: drawing, rect: pageRect, scale: 3)
                    image.draw(in: bounds)
                }

                if let result = result {
                    drawFeedback(pageIndex: index,
                                 layout: layout,
                                 result: result,
                                 recognized: recognized,
                                 in: cg)
                }
            }
        }
    }

    /// 손글씨만(배경 투명) 이미지로. 라이트 모드로 고정해 검정 잉크가 뒤집히지 않게 한다.
    static func inkImage(drawing: PKDrawing, rect: CGRect, scale: CGFloat) -> UIImage {
        var image = UIImage()
        UITraitCollection(userInterfaceStyle: .light).performAsCurrent {
            image = drawing.image(from: rect, scale: scale)
        }
        return image
    }

    // MARK: 피드백 (빨강)

    private static func drawFeedback(pageIndex: Int,
                                     layout: ExamLayout,
                                     result: ResultFile,
                                     recognized: [String: String],
                                     in ctx: CGContext) {
        let red = Paper.feedbackRed

        if pageIndex == 0 {
            let score = ExamLayout.attributed("\(result.score) / \(result.total)",
                                              size: 26,
                                              weight: .bold,
                                              color: red,
                                              alignment: .right)
            score.draw(with: CGRect(x: Paper.left, y: Paper.top - 4, width: Paper.contentWidth, height: 34),
                       options: [.usesLineFragmentOrigin, .usesFontLeading],
                       context: nil)
        }

        for wrong in result.wrong {
            guard let box = layout.box(id: wrong.id), box.page == pageIndex + 1 else { continue }

            ctx.setStrokeColor(red.cgColor)
            ctx.setLineWidth(1.6)

            if box.type == .grammarChoice {
                let picked = (recognized[box.id] ?? "").uppercased()
                let correct = box.answer.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
                for (i, letter) in box.choiceLetters.enumerated() where i < box.choiceRects.count {
                    let row = box.choiceRects[i]
                    let mark = CGRect(x: row.minX - 3, y: row.minY + 3, width: 36, height: 28)
                    if letter.uppercased() == correct {
                        // 정답에 빨간 동그라미
                        ctx.strokeEllipse(in: mark)
                    } else if letter.uppercased() == picked {
                        // 고른 오답에 빨간 X
                        ctx.move(to: CGPoint(x: mark.minX + 4, y: mark.minY + 4))
                        ctx.addLine(to: CGPoint(x: mark.maxX - 4, y: mark.maxY - 4))
                        ctx.move(to: CGPoint(x: mark.maxX - 4, y: mark.minY + 4))
                        ctx.addLine(to: CGPoint(x: mark.minX + 4, y: mark.maxY - 4))
                        ctx.strokePath()
                    }
                }
            }

            var text = wrong.feedback.trimmingCharacters(in: .whitespacesAndNewlines)
            if text.isEmpty {
                text = "정답: \(box.answer)"
            }
            let style = NSMutableParagraphStyle()
            style.lineSpacing = 1
            style.lineBreakMode = .byTruncatingTail
            let attrs: [NSAttributedString.Key: Any] = [
                .font: UIFont.systemFont(ofSize: 11.5, weight: .medium),
                .foregroundColor: red,
                .paragraphStyle: style
            ]
            let string = NSAttributedString(string: text, attributes: attrs)
            string.draw(with: box.feedbackRect,
                        options: [.usesLineFragmentOrigin, .usesFontLeading, .truncatesLastVisibleLine],
                        context: nil)
        }
    }
}
