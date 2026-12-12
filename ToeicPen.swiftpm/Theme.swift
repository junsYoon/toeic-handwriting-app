import SwiftUI
import UIKit

// MARK: - 색

enum Theme {
    /// 앱 바탕 아이보리
    static let bg = Color(hex: 0xF6F1E7)
    /// 카드
    static let card = Color(hex: 0xFBF8F1)
    /// 포인트 색(차분한 파랑) — 하나만 쓴다
    static let accent = Color(hex: 0x3D6A96)
    /// 피드백 전용 빨강
    static let red = Color(hex: 0xC0392B)
    static let ink = Color(hex: 0x1F1F1F)
    static let sub = Color(hex: 0x756F64)
    static let line = Color(hex: 0xE3DBCA)
}

extension Color {
    init(hex: UInt32) {
        self.init(
            red: Double((hex >> 16) & 0xFF) / 255.0,
            green: Double((hex >> 8) & 0xFF) / 255.0,
            blue: Double(hex & 0xFF) / 255.0
        )
    }
}

extension UIColor {
    convenience init(hex: UInt32) {
        self.init(
            red: CGFloat((hex >> 16) & 0xFF) / 255.0,
            green: CGFloat((hex >> 8) & 0xFF) / 255.0,
            blue: CGFloat(hex & 0xFF) / 255.0,
            alpha: 1.0
        )
    }
}

// MARK: - 날짜

enum DayFormat {
    static let calendar: Calendar = {
        var cal = Calendar(identifier: .gregorian)
        cal.firstWeekday = 1
        return cal
    }()

    static let weekdays = ["일", "월", "화", "수", "목", "금", "토"]

    /// "2026-12-12" → Date
    static func parse(_ string: String) -> Date? {
        let parts = string.split(separator: "-")
        guard parts.count == 3,
              let y = Int(parts[0]), let m = Int(parts[1]), let d = Int(parts[2]) else {
            return nil
        }
        var comps = DateComponents()
        comps.year = y
        comps.month = m
        comps.day = d
        comps.hour = 12
        return calendar.date(from: comps)
    }

    /// Date → "2026-12-12"
    static func string(from date: Date) -> String {
        let c = calendar.dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", c.year ?? 0, c.month ?? 0, c.day ?? 0)
    }

    /// "2026-12-12" → "2026.12.12 (토)"
    static func dotted(_ string: String) -> String {
        guard let date = parse(string) else { return string }
        let c = calendar.dateComponents([.year, .month, .day, .weekday], from: date)
        let wd = weekdays[max(0, min(6, (c.weekday ?? 1) - 1))]
        return String(format: "%04d.%02d.%02d", c.year ?? 0, c.month ?? 0, c.day ?? 0) + " (\(wd))"
    }

    /// "Day 1 · 2026.12.12 (토)"
    static func title(day: Int, date: String) -> String {
        return "Day \(day) · \(dotted(date))"
    }

    static var today: String {
        return string(from: Date())
    }

    /// 파일 이름 등에서 YYYY-MM-DD를 찾는다.
    static func findDate(in text: String) -> String? {
        guard let range = text.range(of: "[0-9]{4}-[0-9]{2}-[0-9]{2}", options: .regularExpression) else {
            return nil
        }
        return String(text[range])
    }
}

// MARK: - 공통 뷰

struct Card<Content: View>: View {
    let content: Content

    init(@ViewBuilder content: () -> Content) {
        self.content = content()
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            content
        }
        .padding(22)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Theme.card)
        .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 16, style: .continuous)
                .stroke(Theme.line, lineWidth: 1)
        )
    }
}

struct PrimaryButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.system(size: 17, weight: .semibold))
            .foregroundColor(.white)
            .padding(.vertical, 13)
            .padding(.horizontal, 22)
            .frame(minWidth: 130)
            .background(Theme.accent.opacity(configuration.isPressed ? 0.75 : 1.0))
            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
    }
}

struct SecondaryButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.system(size: 17, weight: .semibold))
            .foregroundColor(Theme.accent)
            .padding(.vertical, 12)
            .padding(.horizontal, 22)
            .frame(minWidth: 130)
            .background(Theme.accent.opacity(configuration.isPressed ? 0.12 : 0.0))
            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 12, style: .continuous)
                    .stroke(Theme.accent, lineWidth: 1.2)
            )
    }
}

/// 가로 막대 하나로 비율을 보여준다.
struct RatioBar: View {
    let label: String
    let correct: Int
    let total: Int

    var body: some View {
        HStack(spacing: 12) {
            Text(label)
                .font(.system(size: 15))
                .foregroundColor(Theme.ink)
                .frame(width: 64, alignment: .leading)
            GeometryReader { geo in
                ZStack(alignment: .leading) {
                    Capsule().fill(Theme.line)
                    Capsule()
                        .fill(Theme.accent)
                        .frame(width: geo.size.width * fraction)
                }
            }
            .frame(height: 8)
            Text("\(correct)/\(total)")
                .font(.system(size: 15, weight: .medium).monospacedDigit())
                .foregroundColor(Theme.sub)
                .frame(width: 52, alignment: .trailing)
        }
    }

    private var fraction: CGFloat {
        guard total > 0 else { return 0 }
        return CGFloat(correct) / CGFloat(total)
    }
}
