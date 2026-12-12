import SwiftUI
import UniformTypeIdentifiers

/// 홈: 오늘의 과제 카드 → 최근 결과 요약 → 파일 가져오기
struct HomeView: View {
    @EnvironmentObject private var store: AppStore
    @State private var examTask: TaskFile?

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 20) {
                    if let task = store.currentTask {
                        TodayCard(task: task) {
                            examTask = task
                        }
                    } else {
                        Card {
                            Text("오늘의 과제")
                                .font(.system(size: 15, weight: .semibold))
                                .foregroundColor(Theme.accent)
                            Text("아직 과제가 없어요. 아래 \"파일 가져오기\"로 task_YYYY-MM-DD.json을 가져오세요.")
                                .font(.system(size: 17))
                                .foregroundColor(Theme.ink)
                        }
                    }

                    RecentResultCard()

                    ImportCard()
                }
                .padding(24)
                .frame(maxWidth: 760)
                .frame(maxWidth: .infinity)
            }
            .background(Theme.bg.ignoresSafeArea())
            .navigationTitle("토익 손글씨 과제")
            .toolbarBackground(Theme.bg, for: .navigationBar)
        }
        .fullScreenCover(item: $examTask) { task in
            ExamView(task: task, store: store)
        }
    }
}

// MARK: - 오늘의 과제 카드

struct TodayCard: View {
    @EnvironmentObject private var store: AppStore
    let task: TaskFile
    let onExam: () -> Void

    var body: some View {
        let sections = store.sections(of: task)
        let done = store.studiedCount(of: task)
        let complete = store.isStudyComplete(task)
        let submitted = store.isSubmitted(task.date)

        Card {
            Text("오늘의 과제")
                .font(.system(size: 15, weight: .semibold))
                .foregroundColor(Theme.accent)

            Text(store.title(for: task.date))
                .font(.system(size: 28, weight: .bold))
                .foregroundColor(Theme.ink)

            if task.date != DayFormat.today {
                Text("오늘(\(DayFormat.dotted(DayFormat.today))) 날짜의 과제 파일이 아직 없어서, 가장 가까운 과제를 보여주고 있어요.")
                    .font(.system(size: 14))
                    .foregroundColor(Theme.sub)
            }

            VStack(spacing: 0) {
                ForEach(sections) { section in
                    let studied = store.isStudied(section, date: task.date)
                    HStack(spacing: 12) {
                        Image(systemName: studied ? "checkmark.circle.fill" : "circle")
                            .font(.system(size: 20))
                            .foregroundColor(studied ? Theme.accent : Theme.line)
                        Text(section.title)
                            .font(.system(size: 17))
                            .foregroundColor(Theme.ink)
                        Spacer()
                        Text("\(section.count(in: task))개")
                            .font(.system(size: 15).monospacedDigit())
                            .foregroundColor(Theme.sub)
                        Text(studied ? "다 봤어요" : "아직")
                            .font(.system(size: 14, weight: .medium))
                            .foregroundColor(studied ? Theme.accent : Theme.sub)
                            .frame(width: 70, alignment: .trailing)
                    }
                    .padding(.vertical, 9)
                }
            }

            HStack(spacing: 12) {
                ProgressView(value: Double(done), total: Double(max(sections.count, 1)))
                    .tint(Theme.accent)
                Text("\(done)/\(sections.count)")
                    .font(.system(size: 15, weight: .medium).monospacedDigit())
                    .foregroundColor(Theme.sub)
            }

            Text("시험: \(task.test.count)문항" + (submitted ? " · 제출함" : ""))
                .font(.system(size: 15))
                .foregroundColor(Theme.sub)

            HStack(spacing: 12) {
                NavigationLink {
                    StudyView(task: task)
                } label: {
                    Text("공부하기")
                }
                .buttonStyle(SecondaryButtonStyle())

                Button {
                    onExam()
                } label: {
                    Label(submitted ? "시험지 다시 열기" : "시험 보기",
                          systemImage: complete ? "pencil.and.outline" : "lock")
                }
                .buttonStyle(PrimaryButtonStyle())
                .disabled(!complete)
                .opacity(complete ? 1.0 : 0.4)
            }

            if !complete {
                Text("네 섹션을 모두 \"다 봤어요\"로 체크하면 시험 보기가 열려요.")
                    .font(.system(size: 14))
                    .foregroundColor(Theme.sub)
            }
        }
    }
}

// MARK: - 최근 결과 요약

struct RecentResultCard: View {
    @EnvironmentObject private var store: AppStore

    var body: some View {
        Card {
            Text("최근 결과")
                .font(.system(size: 15, weight: .semibold))
                .foregroundColor(Theme.accent)

            if let result = store.latestResult {
                Text(store.title(for: result.date))
                    .font(.system(size: 17, weight: .medium))
                    .foregroundColor(Theme.ink)

                HStack(alignment: .firstTextBaseline, spacing: 6) {
                    Text("\(result.score)")
                        .font(.system(size: 40, weight: .bold).monospacedDigit())
                        .foregroundColor(Theme.ink)
                    Text("/ \(result.total)")
                        .font(.system(size: 22, weight: .medium).monospacedDigit())
                        .foregroundColor(Theme.sub)
                }

                let scores = store.sectionScores(for: result.date)
                if !scores.isEmpty {
                    VStack(spacing: 8) {
                        ForEach(scores) { score in
                            RatioBar(label: score.type.label, correct: score.correct, total: score.total)
                        }
                    }
                }

                NavigationLink {
                    RecordDetailScreen(date: result.date)
                } label: {
                    Text("자세히 보기")
                }
                .buttonStyle(SecondaryButtonStyle())
            } else {
                Text("아직 돌려받은 결과가 없어요. 결과 파일(result_날짜.json, result_날짜.pdf)을 가져오면 여기에 요약이 나와요.")
                    .font(.system(size: 16))
                    .foregroundColor(Theme.sub)
            }
        }
    }
}

// MARK: - 파일 가져오기

struct ImportCard: View {
    var body: some View {
        Card {
            Text("파일 가져오기")
                .font(.system(size: 15, weight: .semibold))
                .foregroundColor(Theme.accent)
            Text("파일 앱(iCloud Drive, 구글 드라이브)에서 과제와 결과 파일을 고르세요. 여러 개를 한 번에 골라도 됩니다.")
                .font(.system(size: 16))
                .foregroundColor(Theme.ink)
            VStack(alignment: .leading, spacing: 3) {
                Text("과제  task_YYYY-MM-DD.json")
                Text("결과  result_YYYY-MM-DD.json / result_YYYY-MM-DD.pdf")
            }
            .font(.system(size: 14).monospaced())
            .foregroundColor(Theme.sub)

            ImportButton(title: "파일 가져오기")
        }
    }
}

/// 파일 고르기 버튼. 고른 파일이 과제인지 결과인지는 내용으로 구분한다.
struct ImportButton: View {
    @EnvironmentObject private var store: AppStore
    let title: String
    @State private var picking = false

    var body: some View {
        Button {
            picking = true
        } label: {
            Label(title, systemImage: "square.and.arrow.down")
        }
        .buttonStyle(SecondaryButtonStyle())
        .fileImporter(isPresented: $picking,
                      allowedContentTypes: [UTType.json, UTType.pdf],
                      allowsMultipleSelection: true) { result in
            switch result {
            case .success(let urls):
                store.importFiles(urls)
            case .failure(let error):
                store.notice = "파일을 열지 못했어요: \(error.localizedDescription)"
            }
        }
    }
}
