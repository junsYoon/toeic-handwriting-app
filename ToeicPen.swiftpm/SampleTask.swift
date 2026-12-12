import Foundation

/// 앱에 들어 있는 테스트용 샘플 과제.
/// Resources/task_2026-12-12.json 과 같은 내용이며, 번들에서 파일을 못 찾을 때 대신 쓴다.
enum SampleTask {
    static let fileName = "task_2026-12-12"

    static var data: Data {
        if let url = Bundle.main.url(forResource: fileName, withExtension: "json"),
           let data = try? Data(contentsOf: url) {
            return data
        }
        return Data(embedded.utf8)
    }

    static let embedded = #"""
{
  "date": "2026-12-12",
  "day": 1,
  "study": {
    "words_basic": [
      {
        "en": "apply",
        "ko": "지원하다"
      },
      {
        "en": "order",
        "ko": "주문하다"
      },
      {
        "en": "price",
        "ko": "가격"
      },
      {
        "en": "office",
        "ko": "사무실"
      },
      {
        "en": "meeting",
        "ko": "회의"
      },
      {
        "en": "customer",
        "ko": "고객"
      },
      {
        "en": "receipt",
        "ko": "영수증"
      },
      {
        "en": "schedule",
        "ko": "일정"
      },
      {
        "en": "deliver",
        "ko": "배달하다"
      },
      {
        "en": "discount",
        "ko": "할인"
      },
      {
        "en": "employee",
        "ko": "직원"
      },
      {
        "en": "manager",
        "ko": "관리자"
      },
      {
        "en": "product",
        "ko": "제품"
      },
      {
        "en": "service",
        "ko": "서비스"
      },
      {
        "en": "payment",
        "ko": "지불"
      },
      {
        "en": "report",
        "ko": "보고서"
      },
      {
        "en": "company",
        "ko": "회사"
      },
      {
        "en": "arrive",
        "ko": "도착하다"
      },
      {
        "en": "leave",
        "ko": "떠나다"
      },
      {
        "en": "open",
        "ko": "열다"
      },
      {
        "en": "close",
        "ko": "닫다"
      },
      {
        "en": "travel",
        "ko": "여행하다"
      },
      {
        "en": "ticket",
        "ko": "표"
      },
      {
        "en": "station",
        "ko": "역"
      },
      {
        "en": "airport",
        "ko": "공항"
      },
      {
        "en": "hotel",
        "ko": "호텔"
      },
      {
        "en": "reserve",
        "ko": "예약하다"
      },
      {
        "en": "cancel",
        "ko": "취소하다"
      },
      {
        "en": "change",
        "ko": "바꾸다"
      },
      {
        "en": "check",
        "ko": "확인하다"
      }
    ],
    "words_noraengi": [
      {
        "en": "resume",
        "ko": "이력서"
      },
      {
        "en": "applicant",
        "ko": "지원자"
      },
      {
        "en": "requirement",
        "ko": "자격 요건"
      },
      {
        "en": "qualified",
        "ko": "자격을 갖춘"
      },
      {
        "en": "candidate",
        "ko": "후보자"
      },
      {
        "en": "interview",
        "ko": "면접"
      },
      {
        "en": "position",
        "ko": "직책"
      },
      {
        "en": "hire",
        "ko": "고용하다"
      },
      {
        "en": "experience",
        "ko": "경력"
      },
      {
        "en": "opening",
        "ko": "공석"
      },
      {
        "en": "reference",
        "ko": "추천서"
      },
      {
        "en": "degree",
        "ko": "학위"
      },
      {
        "en": "proficiency",
        "ko": "능숙함"
      },
      {
        "en": "confidence",
        "ko": "자신감"
      },
      {
        "en": "professional",
        "ko": "전문적인"
      },
      {
        "en": "eligible",
        "ko": "자격이 있는"
      },
      {
        "en": "submit",
        "ko": "제출하다"
      },
      {
        "en": "recruit",
        "ko": "모집하다"
      },
      {
        "en": "salary",
        "ko": "급여"
      },
      {
        "en": "training",
        "ko": "교육"
      }
    ],
    "sentences": [
      {
        "ko": "나는 그 직책에 지원했다.",
        "en": "I applied for the position."
      },
      {
        "ko": "회의는 오전 10시에 시작한다.",
        "en": "The meeting starts at 10 a.m."
      },
      {
        "ko": "영수증을 보관해 주세요.",
        "en": "Please keep your receipt."
      },
      {
        "ko": "그녀는 매일 사무실에서 일한다.",
        "en": "She works at the office every day."
      },
      {
        "ko": "우리는 호텔 방을 예약했다.",
        "en": "We reserved a hotel room."
      },
      {
        "ko": "그 제품은 내일 배달될 것이다.",
        "en": "The product will be delivered tomorrow."
      },
      {
        "ko": "이력서를 금요일까지 제출해 주세요.",
        "en": "Please submit your resume by Friday."
      },
      {
        "ko": "그는 일정을 변경했다.",
        "en": "He changed the schedule."
      }
    ],
    "grammar": [
      {
        "title": "be동사 현재형 (am / is / are)",
        "explain": "주어에 따라 be동사가 달라집니다. I → am, He/She/It/단수 명사 → is, You/We/They/복수 명사 → are.",
        "examples": [
          "I am a new employee.",
          "The office is closed today.",
          "The reports are on the desk."
        ]
      },
      {
        "title": "일반동사 3인칭 단수 현재 (-s / -es)",
        "explain": "주어가 He, She, It 또는 단수 명사이고 현재 시제이면 동사 끝에 -s나 -es를 붙입니다. 부정문과 의문문은 does를 쓰고 동사는 원형으로 돌아갑니다.",
        "examples": [
          "She works at a hotel.",
          "The store opens at nine.",
          "He does not work on Sundays."
        ]
      },
      {
        "title": "명사 자리: 관사(a / the) 뒤, 형용사 뒤",
        "explain": "a, the, my 같은 말 뒤와 형용사 뒤에는 명사가 옵니다. 토익 Part 5에서 빈칸 앞에 the나 형용사가 있으면 명사를 고르세요.",
        "examples": [
          "the payment (O) / the pay (동사로는 X)",
          "a new product",
          "an important meeting"
        ]
      },
      {
        "title": "조동사 뒤에는 동사원형",
        "explain": "will, can, must, should 뒤에는 항상 동사원형이 옵니다. -s, -ed, -ing를 붙이지 않습니다.",
        "examples": [
          "The manager will arrive tomorrow.",
          "You must submit the report.",
          "Customers can cancel the order."
        ]
      }
    ]
  },
  "test": [
    {
      "id": "q1",
      "type": "word_write",
      "prompt": "지원하다",
      "answer": "apply"
    },
    {
      "id": "q2",
      "type": "word_write",
      "prompt": "영수증",
      "answer": "receipt",
      "review": true
    },
    {
      "id": "q3",
      "type": "word_write",
      "prompt": "일정",
      "answer": "schedule",
      "review": true
    },
    {
      "id": "q4",
      "type": "word_write",
      "prompt": "배달하다",
      "answer": "deliver"
    },
    {
      "id": "q5",
      "type": "word_write",
      "prompt": "할인",
      "answer": "discount"
    },
    {
      "id": "q6",
      "type": "word_write",
      "prompt": "직원",
      "answer": "employee"
    },
    {
      "id": "q7",
      "type": "word_write",
      "prompt": "지불",
      "answer": "payment"
    },
    {
      "id": "q8",
      "type": "word_write",
      "prompt": "예약하다",
      "answer": "reserve"
    },
    {
      "id": "q9",
      "type": "word_write",
      "prompt": "취소하다",
      "answer": "cancel"
    },
    {
      "id": "q10",
      "type": "word_write",
      "prompt": "이력서",
      "answer": "resume"
    },
    {
      "id": "q11",
      "type": "word_write",
      "prompt": "지원자",
      "answer": "applicant"
    },
    {
      "id": "q12",
      "type": "word_write",
      "prompt": "자격을 갖춘",
      "answer": "qualified"
    },
    {
      "id": "q13",
      "type": "word_write",
      "prompt": "면접",
      "answer": "interview"
    },
    {
      "id": "q14",
      "type": "word_write",
      "prompt": "경력",
      "answer": "experience"
    },
    {
      "id": "q15",
      "type": "grammar_choice",
      "prompt": "The office ____ closed on Sundays.",
      "choices": [
        "A am",
        "B is",
        "C are",
        "D be"
      ],
      "answer": "B"
    },
    {
      "id": "q16",
      "type": "sentence",
      "prompt": "나는 그 직책에 지원했다.",
      "answer": "I applied for the position."
    },
    {
      "id": "q17",
      "type": "grammar_choice",
      "prompt": "She ____ at a hotel near the airport.",
      "choices": [
        "A work",
        "B works",
        "C working",
        "D to work"
      ],
      "answer": "B"
    },
    {
      "id": "q18",
      "type": "sentence",
      "prompt": "회의는 오전 10시에 시작한다.",
      "answer": "The meeting starts at 10 a.m."
    },
    {
      "id": "q19",
      "type": "grammar_choice",
      "prompt": "The manager will ____ tomorrow morning.",
      "choices": [
        "A arrives",
        "B arrived",
        "C arrive",
        "D arriving"
      ],
      "answer": "C"
    },
    {
      "id": "q20",
      "type": "sentence",
      "prompt": "영수증을 보관해 주세요.",
      "answer": "Please keep your receipt.",
      "review": true
    },
    {
      "id": "q21",
      "type": "grammar_choice",
      "prompt": "Please check the ____ before you leave.",
      "choices": [
        "A pay",
        "B payment",
        "C paid",
        "D payable"
      ],
      "answer": "B"
    },
    {
      "id": "q22",
      "type": "sentence",
      "prompt": "그녀는 매일 사무실에서 일한다.",
      "answer": "She works at the office every day."
    },
    {
      "id": "q23",
      "type": "grammar_choice",
      "prompt": "The reports ____ on the desk.",
      "choices": [
        "A is",
        "B am",
        "C be",
        "D are"
      ],
      "answer": "D",
      "review": true
    },
    {
      "id": "q24",
      "type": "sentence",
      "prompt": "우리는 호텔 방을 예약했다.",
      "answer": "We reserved a hotel room."
    },
    {
      "id": "q25",
      "type": "grammar_choice",
      "prompt": "He does not ____ on Sundays.",
      "choices": [
        "A work",
        "B works",
        "C worked",
        "D working"
      ],
      "answer": "A"
    },
    {
      "id": "q26",
      "type": "sentence",
      "prompt": "그 제품은 내일 배달될 것이다.",
      "answer": "The product will be delivered tomorrow."
    },
    {
      "id": "q27",
      "type": "grammar_choice",
      "prompt": "We received an important ____ from the customer.",
      "choices": [
        "A order",
        "B ordered",
        "C ordering",
        "D orderly"
      ],
      "answer": "A"
    },
    {
      "id": "q28",
      "type": "sentence",
      "prompt": "이력서를 금요일까지 제출해 주세요.",
      "answer": "Please submit your resume by Friday."
    },
    {
      "id": "q29",
      "type": "grammar_choice",
      "prompt": "You must ____ the report by Friday.",
      "choices": [
        "A submits",
        "B submitting",
        "C submitted",
        "D submit"
      ],
      "answer": "D"
    },
    {
      "id": "q30",
      "type": "sentence",
      "prompt": "그는 일정을 변경했다.",
      "answer": "He changed the schedule."
    }
  ]
}
"""#
}
