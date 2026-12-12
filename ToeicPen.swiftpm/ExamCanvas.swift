import SwiftUI
import UIKit
import PencilKit

/// 한 쪽을 그리는 뷰. 벡터로 다시 그리므로 어떤 배율에서도 글자가 또렷하다.
final class ExamPageView: UIView {
    private let exam: ExamLayout
    private let index: Int

    init(exam: ExamLayout, index: Int) {
        self.exam = exam
        self.index = index
        super.init(frame: .zero)
        isOpaque = true
        backgroundColor = Paper.paperColor
        contentMode = .redraw
        isUserInteractionEnabled = false
    }

    required init?(coder: NSCoder) {
        fatalError("init(coder:) has not been implemented")
    }

    override func draw(_ rect: CGRect) {
        guard let ctx = UIGraphicsGetCurrentContext() else { return }
        let scale = bounds.width / Paper.size.width
        ctx.saveGState()
        ctx.scaleBy(x: scale, y: scale)
        ExamRenderer.drawPage(index, layout: exam, in: ctx)
        ctx.restoreGState()
    }
}

/// 시험 화면 본체.
/// 아래에 종이(쪽 뷰들), 그 위에 투명한 PencilKit 캔버스를 겹친다.
/// 캔버스가 스크롤을 맡고, 종이는 캔버스의 스크롤 위치를 그대로 따라간다.
/// 손글씨 좌표는 화면 크기와 상관없이 항상 A4 pt(595 폭, 쪽을 세로로 이어 붙인 좌표)다.
final class ExamContainerView: UIView, PKCanvasViewDelegate {
    let canvas = PKCanvasView()
    var onDrawingChanged: ((PKDrawing) -> Void)?
    var onSubmit: (() -> Void)?

    private let exam: ExamLayout
    private let column = UIView()
    private let paper = UIView()
    private let submitButton = UIButton(type: .system)
    private var pageViews: [Int: ExamPageView] = [:]
    private var appliedWidth: CGFloat = 0
    private var scale: CGFloat = 1
    private var eraserOn = false
    private var fingerOn = false

    /// 화면이 아주 넓을 때(가로 모드) 종이가 지나치게 커지지 않게 하는 최대 폭
    private static let maxPaperWidth: CGFloat = 920

    init(exam: ExamLayout, drawing: PKDrawing) {
        self.exam = exam
        super.init(frame: .zero)
        backgroundColor = Paper.paperColor

        column.backgroundColor = Paper.paperColor
        column.clipsToBounds = true
        addSubview(column)

        paper.backgroundColor = Paper.paperColor
        column.addSubview(paper)

        submitButton.setTitle("제출", for: .normal)
        submitButton.titleLabel?.font = UIFont.systemFont(ofSize: 20, weight: .semibold)
        submitButton.setTitleColor(UIColor(hex: 0x3D6A96), for: .normal)
        submitButton.layer.borderColor = UIColor(hex: 0x3D6A96).cgColor
        submitButton.layer.borderWidth = 1.5
        submitButton.addAction(UIAction { [weak self] _ in
            self?.onSubmit?()
        }, for: .touchUpInside)
        paper.addSubview(submitButton)

        canvas.backgroundColor = .clear
        canvas.isOpaque = false
        canvas.overrideUserInterfaceStyle = .light
        canvas.drawing = drawing
        canvas.delegate = self
        canvas.drawingPolicy = .pencilOnly
        canvas.tool = PKInkingTool(.pen, color: .black, width: 2.6)
        canvas.contentInsetAdjustmentBehavior = .never
        canvas.showsHorizontalScrollIndicator = false
        canvas.alwaysBounceVertical = true
        canvas.bouncesZoom = false
        column.addSubview(canvas)
    }

    required init?(coder: NSCoder) {
        fatalError("init(coder:) has not been implemented")
    }

    // MARK: 도구

    func apply(eraser: Bool, finger: Bool) {
        if eraser != eraserOn {
            eraserOn = eraser
            if eraser {
                canvas.tool = PKEraserTool(.vector)
            } else {
                canvas.tool = PKInkingTool(.pen, color: .black, width: 2.6)
            }
        }
        if finger != fingerOn {
            fingerOn = finger
            canvas.drawingPolicy = finger ? .anyInput : .pencilOnly
        }
    }

    func undo() {
        canvas.undoManager?.undo()
    }

    // MARK: 배치

    private var totalHeight: CGFloat {
        return CGFloat(exam.pageCount) * Paper.size.height * scale
    }

    override func layoutSubviews() {
        super.layoutSubviews()
        let width = min(bounds.width, ExamContainerView.maxPaperWidth)
        guard width > 0, bounds.height > 0 else { return }

        column.frame = CGRect(x: (bounds.width - width) / 2, y: 0, width: width, height: bounds.height)
        canvas.frame = column.bounds

        if abs(width - appliedWidth) > 0.5 {
            let oldScale = scale
            let oldOffset = canvas.contentOffset.y
            let hadLayout = appliedWidth > 0
            appliedWidth = width
            scale = width / Paper.size.width

            // 캔버스 배율을 "종이 폭 = 화면 폭"으로 고정한다.
            canvas.maximumZoomScale = max(canvas.maximumZoomScale, scale)
            canvas.minimumZoomScale = scale
            canvas.maximumZoomScale = scale
            canvas.zoomScale = scale
            applyContentSize()

            // 배율이 바뀌면 쪽 뷰를 새 크기로 다시 만든다.
            for view in pageViews.values {
                view.removeFromSuperview()
            }
            pageViews.removeAll()

            let rect = exam.submitRect
            let lastTop = CGFloat(exam.pageCount - 1) * Paper.size.height
            submitButton.frame = CGRect(x: rect.minX * scale,
                                        y: (lastTop + rect.minY) * scale,
                                        width: rect.width * scale,
                                        height: rect.height * scale)
            submitButton.layer.cornerRadius = submitButton.frame.height / 2

            if hadLayout && oldScale > 0 {
                let maxOffset = max(0, totalHeight - canvas.bounds.height)
                let y = min(max(0, oldOffset / oldScale * scale), maxOffset)
                canvas.contentOffset = CGPoint(x: 0, y: y)
            }
        }
        applyContentSize()
        syncPaper()
    }

    private func applyContentSize() {
        let size = CGSize(width: Paper.size.width * scale, height: totalHeight)
        if canvas.contentSize != size {
            canvas.contentSize = size
        }
    }

    /// 종이를 캔버스 스크롤 위치에 맞추고, 화면 근처의 쪽만 만들어 둔다.
    private func syncPaper() {
        let offset = canvas.contentOffset
        paper.frame = CGRect(x: -offset.x,
                             y: -offset.y,
                             width: Paper.size.width * scale,
                             height: totalHeight)

        let pageHeight = Paper.size.height * scale
        guard pageHeight > 0 else { return }
        let first = Int(floor(offset.y / pageHeight)) - 1
        let last = Int(floor((offset.y + canvas.bounds.height) / pageHeight)) + 1
        let lower = max(0, first)
        let upper = min(exam.pageCount - 1, last)

        for (index, view) in pageViews where index < lower || index > upper {
            view.removeFromSuperview()
            pageViews[index] = nil
        }
        if lower <= upper {
            for index in lower...upper where pageViews[index] == nil {
                let view = ExamPageView(exam: exam, index: index)
                view.frame = CGRect(x: 0,
                                    y: CGFloat(index) * pageHeight,
                                    width: Paper.size.width * scale,
                                    height: pageHeight)
                paper.insertSubview(view, at: 0)
                pageViews[index] = view
            }
        }
    }

    // 캔버스가 화면 전체를 덮고 있으므로, 제출 버튼 위를 누른 터치만 버튼으로 보낸다.
    override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
        let local = convert(point, to: submitButton)
        if submitButton.bounds.contains(local) {
            return submitButton
        }
        return super.hitTest(point, with: event)
    }

    // MARK: PKCanvasViewDelegate / UIScrollViewDelegate

    func canvasViewDrawingDidChange(_ canvasView: PKCanvasView) {
        applyContentSize()
        onDrawingChanged?(canvasView.drawing)
    }

    func scrollViewDidScroll(_ scrollView: UIScrollView) {
        syncPaper()
    }

    func scrollViewDidZoom(_ scrollView: UIScrollView) {
        syncPaper()
    }
}

/// SwiftUI에서 쓰는 포장
struct ExamCanvasView: UIViewRepresentable {
    @ObservedObject var session: ExamSession

    func makeUIView(context: Context) -> ExamContainerView {
        let view = ExamContainerView(exam: session.layout, drawing: session.initialDrawing)
        let target = session
        view.onDrawingChanged = { [weak target] drawing in
            target?.drawingChanged(drawing)
        }
        view.onSubmit = { [weak target] in
            target?.askConfirm = true
        }
        session.container = view
        view.apply(eraser: session.eraser, finger: session.finger)
        return view
    }

    func updateUIView(_ uiView: ExamContainerView, context: Context) {
        uiView.apply(eraser: session.eraser, finger: session.finger)
    }
}
