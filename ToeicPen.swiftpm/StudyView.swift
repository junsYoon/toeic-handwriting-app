import SwiftUI

/// 공부 화면: 섹션별 목록 + 섹션 끝의 "다 봤어요"
struct StudyView: View {
    @EnvironmentObject private var store: AppStore
    let task: TaskFile

    @State private var section: StudySection = .wordsBasic
    @State private var hideMeaning = false

    private var sections: [StudySection] {
        return store.sections(of: task)
    }

    var body: some View {
        VStack(spacing: 0) {
            Picker("섹션", selection: $section) {
                ForEach(sections) { item in
                    Text(item.shortTitle + (store.isStudied(item, date: task.date) ? " ✓" : ""))
                        .tag(item)
                }
            }
            .pickerStyle(.segmented)
            .padding(.horizontal, 24)
            .padding(.vertical, 12)
            .frame(maxWidth: 760)

            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    header
                    content
                    doneButton
                }
                .padding(.horizontal, 24)
                .padding(.bottom, 40)
                .frame(maxWidth: 760)
                .frame(maxWidth: .infinity)
            }
            // 섹션을 바꾸면 맨 위에서 다시 시작
            .id(section)
        }
        .background(Theme.bg.ignoresSafeArea())
        .navigationTitle(store.title(for: task.date))
        .navigationBarTitleDisplayMode(.inline)
        .toolbarBackground(Theme.bg, for: .navigationBar)
        .onAppear {
            // 처음 들어오면 아직 안 본 첫 섹션으로
            if let first = sections.first(where: { !store.isStudied($0, date: task.date) }) {
                section = first
            } else if let first = sections.first, !sections.contains(section) {
                section = first
            }
        }
    }

    private var header: some View {
        HStack(alignment: .firstTextBaseline) {
            Text(section.title)
                .font(.system(size: 24, weight: .bold))
                .foregroundColor(Theme.ink)
            Text("\(section.count(in: task))개")
                .font(.system(size: 16).monospacedDigit())
                .foregroundColor(Theme.sub)
            Spacer()
            if section == .wordsBasic || section == .wordsNoraengi {
                Toggle(isOn: $hideMeaning) {
                    Text("뜻 가리기")
                        .font(.system(size: 15))
                        .foregroundColor(Theme.sub)
                }
                .toggleStyle(.switch)
                .fixedSize()
            }
        }
        .padding(.top, 8)
    }

    @ViewBuilder
    private var content: some View {
        switch section {
        case .wordsBasic:
            wordGrid(task.study.wordsBasic)
        case .wordsNoraengi:
            wordGrid(task.study.wordsNoraengi)
        case .sentences:
            VStack(spacing: 12) {
                ForEach(Array(task.study.sentences.enumerated()), id: \.offset) { index, item in
                    SentenceCard(number: index + 1, item: item)
                }
            }
        case .grammar:
            VStack(spacing: 12) {
                ForEach(Array(task.study.grammar.enumerated()), id: \.offset) { index, item in
                    GrammarCard(number: index + 1, item: item)
                }
            }
        }
    }

    private func wordGrid(_ words: [WordItem]) -> some View {
        LazyVGrid(columns: [GridItem(.adaptive(minimum: 210), spacing: 12)], spacing: 12) {
            ForEach(Array(words.enumerated()), id: \.offset) { index, word in
                WordCard(number: index + 1, word: word, hideMeaning: hideMeaning)
            }
        }
    }

    private var doneButton: some View {
        let studied = store.isStudied(section, date: task.date)
        return VStack(alignment: .leading, spacing: 10) {
            Button {
                let nowDone = !studied
                store.setStudied(section, date: task.date, done: nowDone)
                if nowDone,
                   let next = sections.first(where: { !store.isStudied($0, date: task.date) }) {
                    section = next
                }
            } label: {
                Label(studied ? "다 봤어요 (체크됨)" : "다 봤어요",
                      systemImage: studied ? "checkmark.circle.fill" : "checkmark.circle")
                    .frame(maxWidth: .infinity)
            }
            .buttonStyle(PrimaryButtonStyle())
            .opacity(studied ? 0.55 : 1.0)

            if store.isStudyComplete(task) {
                Text("네 섹션을 모두 봤어요. 홈으로 돌아가면 \"시험 보기\"가 열려 있어요.")
                    .font(.system(size: 15))
                    .foregroundColor(Theme.accent)
            } else if studied {
                Text("다시 누르면 체크가 풀려요.")
                    .font(.system(size: 14))
                    .foregroundColor(Theme.sub)
            }
        }
        .padding(.top, 12)
    }
}

// MARK: - 카드

struct WordCard: View {
    let number: Int
    let word: WordItem
    let hideMeaning: Bool

    @State private var revealed = false

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text("\(number)")
                .font(.system(size: 12, weight: .medium).monospacedDigit())
                .foregroundColor(Theme.sub)
            Text(word.en)
                .font(.system(size: 22, weight: .semibold))
                .foregroundColor(Theme.ink)
            if hideMeaning && !revealed {
                Text("눌러서 뜻 보기")
                    .font(.system(size: 15))
                    .foregroundColor(Theme.accent)
            } else {
                Text(word.ko)
                    .font(.system(size: 16))
                    .foregroundColor(Theme.sub)
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, minHeight: 96, alignment: .topLeading)
        .background(Theme.card)
        .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 14, style: .continuous)
                .stroke(Theme.line, lineWidth: 1)
        )
        .contentShape(Rectangle())
        .onTapGesture {
            if hideMeaning {
                revealed.toggle()
            }
        }
        .onChange(of: hideMeaning) { _ in
            revealed = false
        }
    }
}

struct SentenceCard: View {
    let number: Int
    let item: SentenceItem

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 14) {
            Text("\(number)")
                .font(.system(size: 15, weight: .medium).monospacedDigit())
                .foregroundColor(Theme.sub)
                .frame(width: 24, alignment: .trailing)
            VStack(alignment: .leading, spacing: 8) {
                Text(item.en)
                    .font(.system(size: 20, weight: .semibold))
                    .foregroundColor(Theme.ink)
                Text(item.ko)
                    .font(.system(size: 17))
                    .foregroundColor(Theme.sub)
            }
            Spacer(minLength: 0)
        }
        .padding(18)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Theme.card)
        .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 14, style: .continuous)
                .stroke(Theme.line, lineWidth: 1)
        )
    }
}

struct GrammarCard: View {
    let number: Int
    let item: GrammarItem

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("\(number). \(item.title)")
                .font(.system(size: 20, weight: .bold))
                .foregroundColor(Theme.ink)
            Text(item.explain)
                .font(.system(size: 17))
                .foregroundColor(Theme.ink)
                .lineSpacing(5)
            if !item.examples.isEmpty {
                VStack(alignment: .leading, spacing: 6) {
                    ForEach(Array(item.examples.enumerated()), id: \.offset) { _, example in
                        HStack(alignment: .firstTextBaseline, spacing: 8) {
                            Text("·")
                                .foregroundColor(Theme.accent)
                            Text(example)
                                .foregroundColor(Theme.ink)
                        }
                        .font(.system(size: 17))
                    }
                }
                .padding(.top, 2)
            }
        }
        .padding(18)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Theme.card)
        .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 14, style: .continuous)
                .stroke(Theme.line, lineWidth: 1)
        )
    }
}
