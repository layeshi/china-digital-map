'use strict';

const publicServiceIndicatorRows = [
  [
    "hospitalBedWorkdays",
    "healthServices",
    "医院病床工作日",
    "日",
    {
      "province": "2024 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      259.4,
      280.9,
      293.4,
      303.5
    ]
  ],
  [
    "publicHospitalBedWorkdays",
    "healthServices",
    "公立医院病床工作日",
    "日",
    {
      "province": "2024 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      277.5,
      303.8,
      319.2,
      325.8
    ]
  ],
  [
    "privateHospitalBedWorkdays",
    "healthServices",
    "民营医院病床工作日",
    "日",
    {
      "province": "2024 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      204.6,
      221.6,
      231.8,
      252.8
    ]
  ],
  [
    "hospitalBedUsePct",
    "healthServices",
    "医院病床使用率",
    "%",
    {
      "province": "2024 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      70.9,
      76.7,
      80.2,
      83.3
    ]
  ],
  [
    "publicHospitalBedUsePct",
    "healthServices",
    "公立医院病床使用率",
    "%",
    {
      "province": "2024 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      75.8,
      83.0,
      87.2,
      89.0
    ]
  ],
  [
    "privateHospitalBedUsePct",
    "healthServices",
    "民营医院病床使用率",
    "%",
    {
      "province": "2024 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      55.9,
      60.6,
      64.2,
      69.3
    ]
  ],
  [
    "hospitalAverageStayDays",
    "healthServices",
    "医院出院者平均住院日",
    "日",
    {
      "province": "2024 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      8.1,
      8.4,
      8.8,
      9.3
    ]
  ],
  [
    "publicHospitalAverageStayDays",
    "healthServices",
    "公立医院出院者平均住院日",
    "日",
    {
      "province": "2024 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      7.6,
      8.0,
      8.4,
      8.8
    ]
  ],
  [
    "privateHospitalAverageStayDays",
    "healthServices",
    "民营医院出院者平均住院日",
    "日",
    {
      "province": "2024 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      8.7,
      10.2,
      10.9,
      11.7
    ]
  ],
  [
    "diagnosisVisits",
    "healthServices",
    "医疗卫生机构诊疗人次",
    "亿人次",
    {
      "province": "2024 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      1.27,
      2.25,
      3.22,
      6.06
    ]
  ],
  [
    "outpatientEmergencyVisits",
    "healthServices",
    "医疗卫生机构门急诊人次",
    "亿人次",
    {
      "province": "2024 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      1.16,
      2.17,
      2.99,
      5.71
    ]
  ],
  [
    "observationCases",
    "healthServices",
    "观察室留观病例数",
    "万例",
    {
      "province": "2024 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      37.95,
      73.49,
      153.59,
      188.54
    ]
  ],
  [
    "healthCheckVisits",
    "healthServices",
    "健康检查人次",
    "万人次",
    {
      "province": "2024 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      690.68,
      1175.91,
      1526.18,
      2386.16
    ]
  ],
  [
    "emergencyCaseFatalityPct",
    "healthServices",
    "急诊病死率",
    "%",
    {
      "province": "2024 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      0.06,
      0.08,
      0.12,
      0.14
    ]
  ],
  [
    "observationCaseFatalityPct",
    "healthServices",
    "观察室病死率",
    "%",
    {
      "province": "2024 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      0.04,
      0.07,
      0.12,
      0.19
    ]
  ],
  [
    "admissions",
    "healthServices",
    "医疗卫生机构入院人次",
    "万人次",
    {
      "province": "2024 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      426.5,
      710.9,
      1077.1,
      1528.1
    ]
  ],
  [
    "discharges",
    "healthServices",
    "医疗卫生机构出院人次",
    "万人次",
    {
      "province": "2024 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      422.9,
      709.1,
      1069.6,
      1524.6
    ]
  ],
  [
    "inpatientSurgeryVisits",
    "healthServices",
    "住院病人手术人次",
    "万人次",
    {
      "province": "2024 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      118.9,
      235.2,
      310.6,
      613.7
    ]
  ],
  [
    "inpatientCaseFatalityPct",
    "healthServices",
    "住院病死率",
    "%",
    {
      "province": "2024 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      0.21,
      0.28,
      0.39,
      0.92
    ]
  ],
  [
    "admissionsPer100OutpatientEmergencyVisits",
    "healthServices",
    "每百门急诊入院人次",
    "人次",
    {
      "province": "2024 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      3.2,
      4.4,
      4.9,
      6.3
    ]
  ],
  [
    "civilAffairsBeds",
    "welfare",
    "提供住宿的民政机构床位数",
    "万张",
    {
      "province": "2024 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      7.32,
      11.44,
      17.52,
      26.78
    ]
  ],
  [
    "elderlyCareBeds",
    "welfare",
    "养老床位数",
    "万张",
    {
      "province": "2024 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      5.85,
      10.91,
      16.61,
      26.33
    ]
  ],
  [
    "childWelfareBeds",
    "welfare",
    "儿童福利和救助床位数",
    "万张",
    {
      "province": "2024 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      0.13,
      0.25,
      0.35,
      0.46
    ]
  ],
  [
    "mentalWelfareBeds",
    "welfare",
    "精神卫生福利床位数",
    "万张",
    {
      "province": "2024 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      0.07,
      0.11,
      0.35,
      0.45
    ]
  ],
  [
    "otherCivilAffairsBeds",
    "welfare",
    "其他民政住宿床位数",
    "万张",
    {
      "province": "2024 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      0.15,
      0.24,
      0.35,
      0.54
    ]
  ],
  [
    "elderlyCareBedsPer1000",
    "welfare",
    "每千名老年人养老床位数",
    "张",
    {
      "province": "2024 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      21.0,
      24.0,
      26.8,
      29.6
    ]
  ],
  [
    "medicalAidInsurancePeople",
    "welfare",
    "资助参加基本医疗保险人数",
    "万人",
    {
      "province": "2024 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      75.8,
      140.2,
      225.4,
      365.3
    ]
  ],
  [
    "medicalAidServiceVisits",
    "welfare",
    "门诊和住院医疗救助人次",
    "万人次",
    {
      "province": "2024 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      248.5,
      342.4,
      544.8,
      842.4
    ]
  ],
  [
    "medicalAidInsuranceFunds",
    "welfare",
    "资助参加基本医疗保险资金数",
    "万元",
    {
      "province": "2024 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      18608.5,
      44964.5,
      65102.3,
      92169.5
    ]
  ],
  [
    "medicalAidServiceFunds",
    "welfare",
    "门诊和住院医疗救助资金数",
    "万元",
    {
      "province": "2024 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      81549.5,
      126459.3,
      213486.0,
      264900.8
    ]
  ],
  [
    "fixedBroadbandUsers",
    "broadband",
    "固定互联网宽带接入用户",
    "万户",
    {
      "province": "2025 年末 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      1036.9,
      1649.8,
      2233.2,
      3486.6
    ]
  ],
  [
    "fixedBroadbandUsersYoYChange",
    "broadband",
    "固定宽带接入用户较上年末增减",
    "万户",
    {
      "province": "2025 年末 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      21.0,
      49.6,
      70.6,
      120.7
    ]
  ],
  [
    "fiberBroadbandUsers",
    "broadband",
    "光纤接入用户（FTTH/O）",
    "万户",
    {
      "province": "2025 年末 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      999.7,
      1536.7,
      2103.6,
      3267.9
    ]
  ],
  [
    "fiberBroadbandUsersYoYChange",
    "broadband",
    "光纤接入用户较上年末增减",
    "万户",
    {
      "province": "2025 年末 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      19.6,
      49.8,
      73.9,
      121.6
    ]
  ],
  [
    "broadband100To999MbpsUsers",
    "broadband",
    "100 至不足 1000 Mbps 固定宽带用户",
    "万户",
    {
      "province": "2025 年末 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      648.1,
      926.5,
      1289.2,
      2140.8
    ]
  ],
  [
    "broadband100To999MbpsUsersYoYChange",
    "broadband",
    "100 至不足 1000 Mbps 固定宽带用户较上年末增减",
    "万户",
    {
      "province": "2025 年末 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      -72.5,
      -33.8,
      -11.4,
      5.1
    ]
  ],
  [
    "broadband1000MbpsUsers",
    "broadband",
    "1000 Mbps 及以上固定宽带用户",
    "万户",
    {
      "province": "2025 年末 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      338.4,
      502.0,
      829.9,
      1076.0
    ]
  ],
  [
    "broadband1000MbpsUsersYoYChange",
    "broadband",
    "1000 Mbps 及以上固定宽带用户较上年末增减",
    "万户",
    {
      "province": "2025 年末 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      49.6,
      86.8,
      111.3,
      141.4
    ]
  ],
  [
    "urbanBroadbandUsers",
    "broadband",
    "城市固定宽带接入用户",
    "万户",
    {
      "province": "2025 年末 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      841.4,
      1207.3,
      1516.2,
      2138.9
    ]
  ],
  [
    "ruralBroadbandUsers",
    "broadband",
    "农村固定宽带接入用户",
    "万户",
    {
      "province": "2025 年末 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      157.1,
      370.6,
      709.7,
      1182.1
    ]
  ],
  [
    "broadband100MbpsUsers",
    "broadband",
    "100 Mbps 及以上固定宽带用户",
    "万户",
    {
      "province": "2025 年末 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      997.6,
      1555.6,
      2089.5,
      3238.7
    ]
  ],
  [
    "fiberBroadbandShare",
    "broadband",
    "光纤用户占固定宽带用户比重",
    "%",
    {
      "province": "2025 年末 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      94.33,
      95.49,
      96.31,
      97.37
    ]
  ],
  [
    "gigabitBroadbandShare",
    "broadband",
    "千兆及以上用户占固定宽带用户比重",
    "%",
    {
      "province": "2025 年末 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      31.19,
      33.38,
      34.92,
      37.13
    ]
  ],
  [
    "ruralBroadbandShare",
    "broadband",
    "农村用户占固定宽带用户比重",
    "%",
    {
      "province": "2025 年末 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      19.53,
      26.29,
      31.22,
      35.3
    ]
  ],
  [
    "homeBroadbandHouseholdPenetrationPct",
    "broadband",
    "家庭宽带接入用户家庭普及率",
    "%",
    {
      "province": "仅列云南地市",
      "city": "2025 年 · 云南州（市）",
      "county": "仅列云南地市"
    },
    [
      95.03,
      98.16,
      103.41,
      116.64
    ]
  ],
  [
    "fiberBroadbandSharePct",
    "broadband",
    "光纤用户占比",
    "%",
    {
      "province": "仅列云南地市",
      "city": "2025 年 · 云南州（市）",
      "county": "仅列云南地市"
    },
    [
      96.08,
      97.57,
      98.32,
      98.7
    ]
  ]
];

const publicServiceTopics = {
  "health": {
    "label": "医疗服务",
    "period": "2024 年",
    "level": "province",
    "scope": null,
    "summaryId": 100000,
    "defaultKey": "hospitalBedUsePct",
    "keys": [
      "hospitalBedWorkdays",
      "publicHospitalBedWorkdays",
      "privateHospitalBedWorkdays",
      "hospitalBedUsePct",
      "publicHospitalBedUsePct",
      "privateHospitalBedUsePct",
      "hospitalAverageStayDays",
      "publicHospitalAverageStayDays",
      "privateHospitalAverageStayDays",
      "diagnosisVisits",
      "outpatientEmergencyVisits",
      "observationCases",
      "healthCheckVisits",
      "emergencyCaseFatalityPct",
      "observationCaseFatalityPct",
      "admissions",
      "discharges",
      "inpatientSurgeryVisits",
      "inpatientCaseFatalityPct",
      "admissionsPer100OutpatientEmergencyVisits"
    ]
  },
  "welfare": {
    "label": "养老与救助",
    "period": "2024 年",
    "level": "province",
    "scope": null,
    "summaryId": 100000,
    "defaultKey": "elderlyCareBedsPer1000",
    "keys": [
      "civilAffairsBeds",
      "elderlyCareBeds",
      "childWelfareBeds",
      "mentalWelfareBeds",
      "otherCivilAffairsBeds",
      "elderlyCareBedsPer1000",
      "medicalAidInsurancePeople",
      "medicalAidServiceVisits",
      "medicalAidInsuranceFunds",
      "medicalAidServiceFunds"
    ]
  },
  "broadband": {
    "label": "全国宽带",
    "period": "2025 年末",
    "level": "province",
    "scope": null,
    "summaryId": 100000,
    "defaultKey": "fixedBroadbandUsers",
    "keys": [
      "fixedBroadbandUsers",
      "fixedBroadbandUsersYoYChange",
      "fiberBroadbandUsers",
      "fiberBroadbandUsersYoYChange",
      "broadband100To999MbpsUsers",
      "broadband100To999MbpsUsersYoYChange",
      "broadband1000MbpsUsers",
      "broadband1000MbpsUsersYoYChange",
      "urbanBroadbandUsers",
      "ruralBroadbandUsers",
      "broadband100MbpsUsers",
      "fiberBroadbandShare",
      "gigabitBroadbandShare",
      "ruralBroadbandShare"
    ]
  },
  "yunnan": {
    "label": "云南通信",
    "period": "2025 年 · 云南州（市）",
    "level": "city",
    "scope": 530000,
    "summaryId": 530000,
    "defaultKey": "fiberBroadbandSharePct",
    "keys": [
      "homeBroadbandHouseholdPenetrationPct",
      "fiberBroadbandSharePct"
    ]
  }
};

const publicServiceMetricNotes = {
  "hospitalBedWorkdays": "实际占用总床日数 ÷ 平均开放病床数。",
  "publicHospitalBedWorkdays": "实际占用总床日数 ÷ 平均开放病床数。",
  "privateHospitalBedWorkdays": "实际占用总床日数 ÷ 平均开放病床数。",
  "hospitalBedUsePct": "实际占用总床日数 ÷ 实际开放总床日数 × 100%。",
  "publicHospitalBedUsePct": "实际占用总床日数 ÷ 实际开放总床日数 × 100%。",
  "privateHospitalBedUsePct": "实际占用总床日数 ÷ 实际开放总床日数 × 100%。",
  "hospitalAverageStayDays": "出院者占用总床日数 ÷ 出院人次。",
  "publicHospitalAverageStayDays": "出院者占用总床日数 ÷ 出院人次。",
  "privateHospitalAverageStayDays": "出院者占用总床日数 ÷ 出院人次。",
  "diagnosisVisits": "诊疗服务发生的人次，含门急诊等多类诊疗服务。",
  "outpatientEmergencyVisits": "诊疗人次的其中项，包括门诊和急诊。",
  "observationCases": "医疗卫生机构观察室留观病例。",
  "healthCheckVisits": "医疗卫生机构健康检查服务人次。",
  "emergencyCaseFatalityPct": "急诊室死亡人数 ÷ 急诊人次 × 100%。",
  "observationCaseFatalityPct": "观察室死亡人数 ÷ 观察室留观人次 × 100%。",
  "admissions": "报告期内入院的服务人次。",
  "discharges": "含医嘱离院、转院、非医嘱离院、死亡等离院方式。",
  "inpatientSurgeryVisits": "同一患者住院期间多次手术按实际次数计。",
  "inpatientCaseFatalityPct": "出院人次中的死亡人数 ÷ 出院人次 × 100%。",
  "admissionsPer100OutpatientEmergencyVisits": "分母为门急诊人次，沿用年鉴原值。表 22-9 的门急诊总人次与该比率使用的分母口径未获核实。",
  "civilAffairsBeds": "两表均使用 2024 年全国及 31 个省区市的原表数值。",
  "elderlyCareBeds": "两表均使用 2024 年全国及 31 个省区市的原表数值。",
  "childWelfareBeds": "两表均使用 2024 年全国及 31 个省区市的原表数值。",
  "mentalWelfareBeds": "两表均使用 2024 年全国及 31 个省区市的原表数值。",
  "otherCivilAffairsBeds": "两表均使用 2024 年全国及 31 个省区市的原表数值。",
  "elderlyCareBedsPer1000": "两表均使用 2024 年全国及 31 个省区市的原表数值。",
  "medicalAidInsurancePeople": "两表均使用 2024 年全国及 31 个省区市的原表数值。",
  "medicalAidServiceVisits": "两表均使用 2024 年全国及 31 个省区市的原表数值。",
  "medicalAidInsuranceFunds": "两表均使用 2024 年全国及 31 个省区市的原表数值。",
  "medicalAidServiceFunds": "两表均使用 2024 年全国及 31 个省区市的原表数值。",
  "fixedBroadbandUsers": "2025年12月末登记在网的固定宽带接入用户，单位万户，按基础电信企业合计口径统计。",
  "fixedBroadbandUsersYoYChange": "2025年12月末登记在网的固定宽带接入用户，单位万户，按基础电信企业合计口径统计。",
  "fiberBroadbandUsers": "2025年12月末登记在网的固定宽带接入用户，单位万户，按基础电信企业合计口径统计。",
  "fiberBroadbandUsersYoYChange": "2025年12月末登记在网的固定宽带接入用户，单位万户，按基础电信企业合计口径统计。",
  "broadband100To999MbpsUsers": "2025年12月末登记在网的固定宽带接入用户，单位万户，按基础电信企业合计口径统计。",
  "broadband100To999MbpsUsersYoYChange": "2025年12月末登记在网的固定宽带接入用户，单位万户，按基础电信企业合计口径统计。",
  "broadband1000MbpsUsers": "2025年12月末登记在网的固定宽带接入用户，单位万户，按基础电信企业合计口径统计。",
  "broadband1000MbpsUsersYoYChange": "2025年12月末登记在网的固定宽带接入用户，单位万户，按基础电信企业合计口径统计。",
  "urbanBroadbandUsers": "2025年12月末登记在网的固定宽带接入用户，单位万户，按基础电信企业合计口径统计。",
  "ruralBroadbandUsers": "2025年12月末登记在网的固定宽带接入用户，单位万户，按基础电信企业合计口径统计。",
  "broadband100MbpsUsers": "2025年12月末登记在网的固定宽带接入用户，单位万户，按基础电信企业合计口径统计。",
  "fiberBroadbandShare": "采用同一期分省原表，以光纤接入用户（FTTH/O）除以固定互联网宽带接入用户总数。分子与分母均为接入用户数。",
  "gigabitBroadbandShare": "采用同一期分省原表，以1000 Mbps 及以上固定宽带用户除以固定互联网宽带接入用户总数。分子与分母均为接入用户数。",
  "ruralBroadbandShare": "采用同一期分省原表，以农村固定宽带接入用户除以固定互联网宽带接入用户总数。分子与分母均为接入用户数。",
  "homeBroadbandHouseholdPenetrationPct": "2025年末。仅覆盖云南省和下辖16个州、市。2025年数值为云南省通信管理局公报初步统计数。",
  "fiberBroadbandSharePct": "2025年末。仅覆盖云南省和下辖16个州、市。2025年数值为云南省通信管理局公报初步统计数。"
};

