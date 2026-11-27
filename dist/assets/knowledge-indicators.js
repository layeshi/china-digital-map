'use strict';

const knowledgeIndicatorRows = [
  [
    "rdFundingIn",
    "science",
    "高校研发项目经费拨入",
    "千元",
    {
      "province": "2023 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      1112666,
      2786763,
      5537808,
      11001158
    ]
  ],
  [
    "rdSpending",
    "science",
    "高校研发项目经费支出",
    "千元",
    {
      "province": "2023 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      936485,
      2172215,
      4771072,
      8723499
    ]
  ],
  [
    "rdBasicFundingIn",
    "science",
    "高校基础研究项目经费拨入",
    "千元",
    {
      "province": "2023 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      530004,
      959325,
      1677675,
      3807658
    ]
  ],
  [
    "rdBasicSpending",
    "science",
    "高校基础研究项目经费支出",
    "千元",
    {
      "province": "2023 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      491224,
      731220,
      1448195,
      3286741
    ]
  ],
  [
    "rdAppliedFundingIn",
    "science",
    "高校应用研究项目经费拨入",
    "千元",
    {
      "province": "2023 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      428826,
      1102643,
      2407991,
      5178542
    ]
  ],
  [
    "rdAppliedSpending",
    "science",
    "高校应用研究项目经费支出",
    "千元",
    {
      "province": "2023 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      360018,
      775080,
      1924308,
      3865057
    ]
  ],
  [
    "rdExperimentalFundingIn",
    "science",
    "高校试验发展项目经费拨入",
    "千元",
    {
      "province": "2023 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      100050,
      383016,
      724795,
      1567030
    ]
  ],
  [
    "rdExperimentalSpending",
    "science",
    "高校试验发展项目经费支出",
    "千元",
    {
      "province": "2023 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      79308,
      327540,
      520286,
      1171589
    ]
  ],
  [
    "surveyedSchools",
    "science",
    "纳入科技统计的高校数",
    "所",
    {
      "province": "2023 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      41,
      56,
      83,
      106
    ]
  ],
  [
    "rdPersonnel",
    "science",
    "高校研究与发展人员",
    "人",
    {
      "province": "2023 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      7653,
      16424,
      21700,
      31923
    ]
  ],
  [
    "rdPersonnelFte",
    "science",
    "高校研究与发展人员全时当量",
    "人年",
    {
      "province": "2023 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      6121,
      13137,
      17355,
      25534
    ]
  ],
  [
    "rdProjectCount",
    "science",
    "高校研究与发展项目数",
    "项",
    {
      "province": "2023 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      11946,
      19423,
      28389,
      51861
    ]
  ],
  [
    "rdProjectPersonnelFte",
    "science",
    "高校研发项目当年投入人员",
    "人年",
    {
      "province": "2023 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      5103,
      10954,
      14472,
      21290
    ]
  ],
  [
    "rdProjectGraduateParticipants",
    "science",
    "高校研发项目参与研究生",
    "人",
    {
      "province": "2023 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      12088,
      26106,
      34988,
      65986
    ]
  ],
  [
    "rdProjectBasicPersonnelFte",
    "science",
    "高校基础研究项目当年投入人员",
    "人年",
    {
      "province": "2023 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      2842,
      4971,
      6819,
      8924
    ]
  ],
  [
    "rdProjectAppliedPersonnelFte",
    "science",
    "高校应用研究项目当年投入人员",
    "人年",
    {
      "province": "2023 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      2269,
      5418,
      7317,
      11153
    ]
  ],
  [
    "rdProjectExperimentalPersonnelFte",
    "science",
    "高校试验发展项目当年投入人员",
    "人年",
    {
      "province": "2023 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      314,
      611,
      1719,
      2375
    ]
  ],
  [
    "libraryCount",
    "culture",
    "公共图书馆数",
    "个",
    {
      "province": "2024 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      51,
      102,
      119,
      150
    ]
  ],
  [
    "libraryHoldings",
    "culture",
    "公共图书馆总藏量",
    "万册件",
    {
      "province": "2024 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      2339,
      2771,
      4746,
      6056
    ]
  ],
  [
    "libraryCirculation",
    "culture",
    "公共图书馆总流通人次",
    "万人次",
    {
      "province": "2024 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      1000,
      2109,
      3149,
      6050
    ]
  ],
  [
    "libraryFloorPer10000",
    "culture",
    "每万人拥有公共图书馆建筑面积",
    "平方米",
    {
      "province": "2024 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      133.0,
      158.6,
      185.6,
      218.1
    ]
  ],
  [
    "stateMuseumCount",
    "culture",
    "国有博物馆数",
    "个",
    {
      "province": "2024 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      66,
      117,
      149,
      202
    ]
  ],
  [
    "stateMuseumVisitors",
    "culture",
    "国有博物馆参观人次",
    "万人次",
    {
      "province": "2024 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      1485,
      2931,
      4040,
      7396
    ]
  ],
  [
    "stateMuseumMinorVisitors",
    "culture",
    "国有博物馆未成年人参观人次",
    "万人次",
    {
      "province": "2024 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      394,
      606,
      863,
      1786
    ]
  ]
];
