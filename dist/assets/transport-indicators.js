'use strict';

const transportIndicatorRows = [
  [
    "roadPassengerTrips",
    "transport",
    "公路营业性客运量",
    "万人次",
    {
      "province": "2025 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      19047,
      30554,
      37157,
      58202
    ]
  ],
  [
    "roadPassengerTripsYoyPct",
    "transport",
    "公路营业性客运量同比",
    "%",
    {
      "province": "2025 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      -6.3,
      -2.8,
      -1.7,
      2.7
    ]
  ],
  [
    "waterPassengerTrips",
    "transport",
    "水路营业性客运量",
    "万人次",
    {
      "province": "2025 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      182,
      323,
      714,
      1532
    ]
  ],
  [
    "waterPassengerTripsYoyPct",
    "transport",
    "水路营业性客运量同比",
    "%",
    {
      "province": "2025 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      -13.0,
      -6.1,
      2.5,
      11.2
    ]
  ],
  [
    "roadFreightTons",
    "transport",
    "公路营业性货运量",
    "万吨",
    {
      "province": "2025 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      48056,
      116711,
      164841,
      214175
    ]
  ],
  [
    "roadFreightTonsYoyPct",
    "transport",
    "公路营业性货运量同比",
    "%",
    {
      "province": "2025 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      1.3,
      2.6,
      3.8,
      5.2
    ]
  ],
  [
    "waterFreightTons",
    "transport",
    "水路营业性货运量",
    "万吨",
    {
      "province": "2025 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      6783,
      18869,
      30859,
      104173
    ]
  ],
  [
    "waterFreightTonsYoyPct",
    "transport",
    "水路营业性货运量同比",
    "%",
    {
      "province": "2025 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      -1.4,
      1.5,
      3.8,
      7.9
    ]
  ],
  [
    "portCargoTons",
    "transport",
    "港口货物吞吐量合计",
    "万吨",
    {
      "province": "2025 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      5027,
      30616,
      75656,
      144862
    ]
  ],
  [
    "portForeignTradeCargoTons",
    "transport",
    "港口外贸货物吞吐量合计",
    "万吨",
    {
      "province": "2025 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      168,
      2153,
      23069,
      70588
    ]
  ],
  [
    "portContainerTeu",
    "transport",
    "港口集装箱吞吐量合计",
    "万TEU",
    {
      "province": "2025 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      91,
      314,
      1197,
      2952
    ]
  ],
  [
    "coastalPortCargoTons",
    "transport",
    "沿海港口货物吞吐量",
    "万吨",
    {
      "province": "2025 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      59485,
      73328,
      81153,
      177653
    ]
  ],
  [
    "coastalPortForeignTradeCargoTons",
    "transport",
    "沿海港口外贸货物吞吐量",
    "万吨",
    {
      "province": "2025 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      22950,
      30346,
      47761,
      70207
    ]
  ],
  [
    "coastalPortContainerTeu",
    "transport",
    "沿海港口集装箱吞吐量",
    "万TEU",
    {
      "province": "2025 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      818,
      1368,
      2403,
      5061
    ]
  ],
  [
    "inlandPortCargoTons",
    "transport",
    "内河港口货物吞吐量",
    "万吨",
    {
      "province": "2025 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      1905,
      8032,
      28649,
      44076
    ]
  ],
  [
    "inlandPortForeignTradeCargoTons",
    "transport",
    "内河港口外贸货物吞吐量",
    "万吨",
    {
      "province": "2025 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      14,
      168,
      560,
      2193
    ]
  ],
  [
    "inlandPortContainerTeu",
    "transport",
    "内河港口集装箱吞吐量",
    "万TEU",
    {
      "province": "2025 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      6,
      91,
      191,
      314
    ]
  ],
  [
    "metroOperatingLengthKm",
    "urbanRail",
    "运营线路总里程",
    "公里",
    {
      "province": "2025 年 · 直辖城市点",
      "city": "2025 年 · 城市轨道交通",
      "county": "按运营统计城市列示"
    },
    [
      44.83,
      94.46,
      165.85,
      397.55
    ]
  ],
  [
    "metroSubwayLengthKm",
    "urbanRail",
    "地铁运营里程",
    "公里",
    {
      "province": "2025 年 · 直辖城市点",
      "city": "2025 年 · 城市轨道交通",
      "county": "按运营统计城市列示"
    },
    [
      74.28,
      120.47,
      198.4,
      403.02
    ]
  ],
  [
    "metroRegionalRapidLengthKm",
    "urbanRail",
    "市域快轨运营里程",
    "公里",
    {
      "province": "2025 年 · 直辖城市点",
      "city": "2025 年 · 城市轨道交通",
      "county": "按运营统计城市列示"
    },
    [
      33.7,
      46.38,
      76.43,
      115.33
    ]
  ],
  [
    "metroTramLengthKm",
    "urbanRail",
    "有轨电车运营里程",
    "公里",
    {
      "province": "2025 年 · 直辖城市点",
      "city": "2025 年 · 城市轨道交通",
      "county": "按运营统计城市列示"
    },
    [
      13.8,
      20.76,
      26.3,
      39.8
    ]
  ],
  [
    "metroUndergroundLengthKm",
    "urbanRail",
    "地下线运营里程",
    "公里",
    {
      "province": "2025 年 · 直辖城市点",
      "city": "2025 年 · 城市轨道交通",
      "county": "按运营统计城市列示"
    },
    [
      45.84,
      93.42,
      181.9,
      340.64
    ]
  ],
  [
    "metroGroundLengthKm",
    "urbanRail",
    "地面线运营里程",
    "公里",
    {
      "province": "2025 年 · 直辖城市点",
      "city": "2025 年 · 城市轨道交通",
      "county": "按运营统计城市列示"
    },
    [
      1.86,
      13.4,
      20.07,
      44.59
    ]
  ],
  [
    "metroElevatedLengthKm",
    "urbanRail",
    "高架线运营里程",
    "公里",
    {
      "province": "2025 年 · 直辖城市点",
      "city": "2025 年 · 城市轨道交通",
      "county": "按运营统计城市列示"
    },
    [
      7.31,
      22.03,
      42.1,
      89.08
    ]
  ],
  [
    "metroStationCount",
    "urbanRail",
    "车站数",
    "座",
    {
      "province": "2025 年 · 直辖城市点",
      "city": "2025 年 · 城市轨道交通",
      "county": "按运营统计城市列示"
    },
    [
      31.0,
      60.0,
      129.0,
      259.0
    ]
  ],
  [
    "metroTransferStationCount",
    "urbanRail",
    "换乘站数",
    "座",
    {
      "province": "2025 年 · 直辖城市点",
      "city": "2025 年 · 城市轨道交通",
      "county": "按运营统计城市列示"
    },
    [
      6.0,
      15.0,
      36.0,
      59.0
    ]
  ],
  [
    "metroYardCount",
    "urbanRail",
    "车辆段或停车场数",
    "座",
    {
      "province": "2025 年 · 直辖城市点",
      "city": "2025 年 · 城市轨道交通",
      "county": "按运营统计城市列示"
    },
    [
      6.0,
      11.0,
      19.0,
      31.0
    ]
  ],
  [
    "metroPassengerTrips",
    "urbanRail",
    "全年客运量",
    "万人次",
    {
      "province": "2025 年 · 直辖城市点",
      "city": "2025 年 · 城市轨道交通",
      "county": "按运营统计城市列示"
    },
    [
      4878.24,
      14368.94,
      40265.43,
      113393.62
    ]
  ],
  [
    "metroDailyPassengerTrips",
    "urbanRail",
    "日均客运量",
    "万人次",
    {
      "province": "2025 年 · 直辖城市点",
      "city": "2025 年 · 城市轨道交通",
      "county": "按运营统计城市列示"
    },
    [
      13.37,
      39.37,
      110.32,
      310.67
    ]
  ],
  [
    "metroStationEntries",
    "urbanRail",
    "全年进站量",
    "万人次",
    {
      "province": "2025 年 · 直辖城市点",
      "city": "2025 年 · 城市轨道交通",
      "county": "按运营统计城市列示"
    },
    [
      4270.89,
      12339.12,
      23548.33,
      66704.36
    ]
  ],
  [
    "metroPassengerTurnover",
    "urbanRail",
    "客运周转量",
    "万人次公里",
    {
      "province": "2025 年 · 直辖城市点",
      "city": "2025 年 · 城市轨道交通",
      "county": "按运营统计城市列示"
    },
    [
      44748.09,
      110344.28,
      256979.94,
      929105.54
    ]
  ],
  [
    "metroPassengerIntensity",
    "urbanRail",
    "客运强度",
    "万人次/公里·日",
    {
      "province": "2025 年 · 直辖城市点",
      "city": "2025 年 · 城市轨道交通",
      "county": "按运营统计城市列示"
    },
    [
      0.23,
      0.45,
      0.58,
      0.82
    ]
  ],
  [
    "metroPassengerFlowDensity",
    "urbanRail",
    "客流密度",
    "万人次公里/公里·日",
    {
      "province": "2025 年 · 直辖城市点",
      "city": "2025 年 · 城市轨道交通",
      "county": "按运营统计城市列示"
    },
    [
      2.25,
      3.69,
      4.41,
      6.71
    ]
  ],
  [
    "metroMaxDailyLineTrips",
    "urbanRail",
    "线路最高日客运量",
    "万人次",
    {
      "province": "2025 年 · 直辖城市点",
      "city": "2025 年 · 城市轨道交通",
      "county": "按运营统计城市列示"
    },
    [
      24.75,
      44.17,
      62.42,
      119.05
    ]
  ],
  [
    "metroMaxDailyStationTrips",
    "urbanRail",
    "车站最高日乘降量",
    "万人次",
    {
      "province": "2025 年 · 直辖城市点",
      "city": "2025 年 · 城市轨道交通",
      "county": "按运营统计城市列示"
    },
    [
      15.85,
      23.72,
      35.37,
      44.85
    ]
  ],
  [
    "roadPassengerTurnover2019",
    "transport",
    "公路旅客周转量（2019年）",
    "亿人公里",
    {
      "province": "2019 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      54.16,
      108.49,
      153.02,
      243.93
    ]
  ],
  [
    "waterPassengerTurnover2019",
    "transport",
    "水运旅客周转量（2019年）",
    "亿人公里",
    {
      "province": "2019 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      0.33,
      0.92,
      2.14,
      4.08
    ]
  ],
  [
    "roadFreightTurnover2019",
    "transport",
    "公路货物周转量（2019年）",
    "亿吨公里",
    {
      "province": "2019 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      684.6,
      1276.68,
      2055.13,
      3247.08
    ]
  ],
  [
    "waterFreightTurnover2019",
    "transport",
    "水运货物周转量（2019年）",
    "亿吨公里",
    {
      "province": "2019 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      51.09,
      966.91,
      2739.94,
      9403.93
    ]
  ],
  [
    "roadPassengerTurnover2020",
    "transport",
    "公路旅客周转量（2020年）",
    "亿人公里",
    {
      "province": "2020 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      54.16,
      108.49,
      153.02,
      243.93
    ]
  ],
  [
    "waterPassengerTurnover2020",
    "transport",
    "水运旅客周转量（2020年）",
    "亿人公里",
    {
      "province": "2020 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      0.33,
      0.92,
      2.14,
      4.08
    ]
  ],
  [
    "roadFreightTurnover2020",
    "transport",
    "公路货物周转量（2020年）",
    "亿吨公里",
    {
      "province": "2020 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      684.6,
      1276.68,
      2055.13,
      3247.08
    ]
  ],
  [
    "waterFreightTurnover2020",
    "transport",
    "水运货物周转量（2020年）",
    "亿吨公里",
    {
      "province": "2020 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      51.09,
      966.91,
      2739.94,
      9403.93
    ]
  ],
  [
    "roadPassengerTurnover2021",
    "transport",
    "公路旅客周转量（2021年）",
    "亿人公里",
    {
      "province": "2021 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      54.16,
      108.49,
      153.02,
      243.93
    ]
  ],
  [
    "waterPassengerTurnover2021",
    "transport",
    "水运旅客周转量（2021年）",
    "亿人公里",
    {
      "province": "2021 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      0.33,
      0.92,
      2.14,
      4.08
    ]
  ],
  [
    "roadFreightTurnover2021",
    "transport",
    "公路货物周转量（2021年）",
    "亿吨公里",
    {
      "province": "2021 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      684.6,
      1276.68,
      2055.13,
      3247.08
    ]
  ],
  [
    "waterFreightTurnover2021",
    "transport",
    "水运货物周转量（2021年）",
    "亿吨公里",
    {
      "province": "2021 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      51.09,
      966.91,
      2739.94,
      9403.93
    ]
  ],
  [
    "roadPassengerTurnover2022",
    "transport",
    "公路旅客周转量（2022年）",
    "亿人公里",
    {
      "province": "2022 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      54.16,
      108.49,
      153.02,
      243.93
    ]
  ],
  [
    "waterPassengerTurnover2022",
    "transport",
    "水运旅客周转量（2022年）",
    "亿人公里",
    {
      "province": "2022 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      0.33,
      0.92,
      2.14,
      4.08
    ]
  ],
  [
    "roadFreightTurnover2022",
    "transport",
    "公路货物周转量（2022年）",
    "亿吨公里",
    {
      "province": "2022 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      684.6,
      1276.68,
      2055.13,
      3247.08
    ]
  ],
  [
    "waterFreightTurnover2022",
    "transport",
    "水运货物周转量（2022年）",
    "亿吨公里",
    {
      "province": "2022 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      51.09,
      966.91,
      2739.94,
      9403.93
    ]
  ],
  [
    "roadPassengerTurnover2023",
    "transport",
    "公路旅客周转量（2023年）",
    "亿人公里",
    {
      "province": "2023 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      54.16,
      108.49,
      153.02,
      243.93
    ]
  ],
  [
    "waterPassengerTurnover2023",
    "transport",
    "水运旅客周转量（2023年）",
    "亿人公里",
    {
      "province": "2023 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      0.33,
      0.92,
      2.14,
      4.08
    ]
  ],
  [
    "roadFreightTurnover2023",
    "transport",
    "公路货物周转量（2023年）",
    "亿吨公里",
    {
      "province": "2023 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      684.6,
      1276.68,
      2055.13,
      3247.08
    ]
  ],
  [
    "waterFreightTurnover2023",
    "transport",
    "水运货物周转量（2023年）",
    "亿吨公里",
    {
      "province": "2023 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      51.09,
      966.91,
      2739.94,
      9403.93
    ]
  ],
  [
    "roadPassengerTurnover2024",
    "transport",
    "公路旅客周转量（2024年）",
    "亿人公里",
    {
      "province": "2024 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      54.16,
      108.49,
      153.02,
      243.93
    ]
  ],
  [
    "waterPassengerTurnover2024",
    "transport",
    "水运旅客周转量（2024年）",
    "亿人公里",
    {
      "province": "2024 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      0.33,
      0.92,
      2.14,
      4.08
    ]
  ],
  [
    "roadFreightTurnover2024",
    "transport",
    "公路货物周转量（2024年）",
    "亿吨公里",
    {
      "province": "2024 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      684.6,
      1276.68,
      2055.13,
      3247.08
    ]
  ],
  [
    "waterFreightTurnover2024",
    "transport",
    "水运货物周转量（2024年）",
    "亿吨公里",
    {
      "province": "2024 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      51.09,
      966.91,
      2739.94,
      9403.93
    ]
  ],
  [
    "roadPassengerTurnover2025",
    "transport",
    "公路旅客周转量（2025年）",
    "亿人公里",
    {
      "province": "2025 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      54.16,
      108.49,
      153.02,
      243.93
    ]
  ],
  [
    "waterPassengerTurnover2025",
    "transport",
    "水运旅客周转量（2025年）",
    "亿人公里",
    {
      "province": "2025 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      0.33,
      0.92,
      2.14,
      4.08
    ]
  ],
  [
    "roadFreightTurnover2025",
    "transport",
    "公路货物周转量（2025年）",
    "亿吨公里",
    {
      "province": "2025 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      684.6,
      1276.68,
      2055.13,
      3247.08
    ]
  ],
  [
    "waterFreightTurnover2025",
    "transport",
    "水运货物周转量（2025年）",
    "亿吨公里",
    {
      "province": "2025 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      51.09,
      966.91,
      2739.94,
      9403.93
    ]
  ],
  [
    "railPassengerVolume2024",
    "transport",
    "铁路客运量（2024年）",
    "万人",
    {
      "province": "2024 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      5957,
      10496,
      14242,
      21302
    ]
  ],
  [
    "railPassengerVolume2025",
    "transport",
    "铁路客运量（2025年）",
    "万人",
    {
      "province": "2025 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      5957,
      10496,
      14242,
      21302
    ]
  ],
  [
    "railPassengerTurnover2024",
    "transport",
    "铁路旅客周转量（2024年）",
    "亿人公里",
    {
      "province": "2024 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      192.56,
      322.44,
      592.56,
      913.7
    ]
  ],
  [
    "railPassengerTurnover2025",
    "transport",
    "铁路旅客周转量（2025年）",
    "亿人公里",
    {
      "province": "2025 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      192.56,
      322.44,
      592.56,
      913.7
    ]
  ],
  [
    "railFreightVolume2024",
    "transport",
    "铁路货运量（2024年）",
    "万吨",
    {
      "province": "2024 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      4393,
      6356,
      11317,
      18934
    ]
  ],
  [
    "railFreightVolume2025",
    "transport",
    "铁路货运量（2025年）",
    "万吨",
    {
      "province": "2025 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      4393,
      6356,
      11317,
      18934
    ]
  ],
  [
    "railFreightTurnover2024",
    "transport",
    "铁路货物周转量（2024年）",
    "亿吨公里",
    {
      "province": "2024 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      316.76,
      582.79,
      892.23,
      1979.78
    ]
  ],
  [
    "railFreightTurnover2025",
    "transport",
    "铁路货物周转量（2025年）",
    "亿吨公里",
    {
      "province": "2025 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      316.76,
      582.79,
      892.23,
      1979.78
    ]
  ],
  [
    "expressVolume2022",
    "transport",
    "快递业务量（2022年）",
    "万件",
    {
      "province": "2022 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      49204.6,
      145024.6,
      292000.0,
      621000.0
    ]
  ],
  [
    "expressRevenue2022",
    "transport",
    "快递业务收入（2022年）",
    "亿元",
    {
      "province": "2022 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      72.6716,
      136.4,
      265.3,
      457.5
    ]
  ],
  [
    "expressVolumeYoY2022",
    "transport",
    "快递业务量同比（2022年）",
    "%",
    {
      "province": "2022 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      4.2,
      16.0,
      23.7,
      32.2
    ]
  ],
  [
    "expressRevenueYoY2022",
    "transport",
    "快递业务收入同比（2022年）",
    "%",
    {
      "province": "2022 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      4.0,
      9.9,
      14.5,
      20.3
    ]
  ],
  [
    "expressVolume2023",
    "transport",
    "快递业务量（2023年）",
    "万件",
    {
      "province": "2023 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      49204.6,
      145024.6,
      292000.0,
      621000.0
    ]
  ],
  [
    "expressRevenue2023",
    "transport",
    "快递业务收入（2023年）",
    "亿元",
    {
      "province": "2023 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      72.6716,
      136.4,
      265.3,
      457.5
    ]
  ],
  [
    "expressVolumeYoY2023",
    "transport",
    "快递业务量同比（2023年）",
    "%",
    {
      "province": "2023 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      4.2,
      16.0,
      23.7,
      32.2
    ]
  ],
  [
    "expressRevenueYoY2023",
    "transport",
    "快递业务收入同比（2023年）",
    "%",
    {
      "province": "2023 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      4.0,
      9.9,
      14.5,
      20.3
    ]
  ],
  [
    "expressVolume2024",
    "transport",
    "快递业务量（2024年）",
    "万件",
    {
      "province": "2024 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      49204.6,
      145024.6,
      292000.0,
      621000.0
    ]
  ],
  [
    "expressRevenue2024",
    "transport",
    "快递业务收入（2024年）",
    "亿元",
    {
      "province": "2024 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      72.6716,
      136.4,
      265.3,
      457.5
    ]
  ],
  [
    "expressVolumeYoY2024",
    "transport",
    "快递业务量同比（2024年）",
    "%",
    {
      "province": "2024 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      4.2,
      16.0,
      23.7,
      32.2
    ]
  ],
  [
    "expressRevenueYoY2024",
    "transport",
    "快递业务收入同比（2024年）",
    "%",
    {
      "province": "2024 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      4.0,
      9.9,
      14.5,
      20.3
    ]
  ],
  [
    "expressVolume2025",
    "transport",
    "快递业务量（2025年）",
    "万件",
    {
      "province": "2025 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      49204.6,
      145024.6,
      292000.0,
      621000.0
    ]
  ],
  [
    "expressRevenue2025",
    "transport",
    "快递业务收入（2025年）",
    "亿元",
    {
      "province": "2025 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      72.6716,
      136.4,
      265.3,
      457.5
    ]
  ],
  [
    "expressVolumeYoY2025",
    "transport",
    "快递业务量同比（2025年）",
    "%",
    {
      "province": "2025 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      4.2,
      16.0,
      23.7,
      32.2
    ]
  ],
  [
    "expressRevenueYoY2025",
    "transport",
    "快递业务收入同比（2025年）",
    "%",
    {
      "province": "2025 年 · 省级",
      "city": "仅列省级统计",
      "county": "仅列省级统计"
    },
    [
      4.0,
      9.9,
      14.5,
      20.3
    ]
  ],
  [
    "expressCityRevenue",
    "transport",
    "快递业务收入",
    "亿元",
    {
      "province": "2025 年 · 直辖城市点",
      "city": "2025 年 · 榜单城市",
      "county": "按运营统计城市列示"
    },
    [
      82.3,
      121.4,
      152.1,
      234.5
    ]
  ],
  [
    "expressCityProcessed",
    "transport",
    "快递处理量",
    "万件",
    {
      "province": "2025 年 · 直辖城市点",
      "city": "2025 年 · 榜单城市",
      "county": "按运营统计城市列示"
    },
    [
      238105.1,
      316541.1,
      440970.5,
      679658.6
    ]
  ]
];

const transportTopics = {
  "roadWater": {
    "label": "公路水路",
    "period": "2025 年",
    "family": "transport",
    "level": "province",
    "points": false,
    "scope": null,
    "summaryId": 100000,
    "defaultKey": "roadFreightTons",
    "keys": [
      "roadPassengerTrips",
      "roadPassengerTripsYoyPct",
      "waterPassengerTrips",
      "waterPassengerTripsYoyPct",
      "roadFreightTons",
      "roadFreightTonsYoyPct",
      "waterFreightTons",
      "waterFreightTonsYoyPct"
    ],
    "regions": []
  },
  "ports": {
    "label": "港口吞吐",
    "period": "2025 年",
    "family": "transport",
    "level": "province",
    "points": false,
    "scope": null,
    "summaryId": 100000,
    "defaultKey": "portCargoTons",
    "keys": [
      "portCargoTons",
      "portForeignTradeCargoTons",
      "portContainerTeu",
      "coastalPortCargoTons",
      "coastalPortForeignTradeCargoTons",
      "coastalPortContainerTeu",
      "inlandPortCargoTons",
      "inlandPortForeignTradeCargoTons",
      "inlandPortContainerTeu"
    ],
    "regions": []
  },
  "metro": {
    "label": "城市轨道",
    "period": "2025 年 · 城市轨道交通",
    "family": "transport",
    "level": "city",
    "points": true,
    "scope": null,
    "summaryId": 100000,
    "defaultKey": "metroOperatingLengthKm",
    "keys": [
      "metroOperatingLengthKm",
      "metroSubwayLengthKm",
      "metroRegionalRapidLengthKm",
      "metroTramLengthKm",
      "metroUndergroundLengthKm",
      "metroGroundLengthKm",
      "metroElevatedLengthKm",
      "metroStationCount",
      "metroTransferStationCount",
      "metroYardCount",
      "metroPassengerTrips",
      "metroDailyPassengerTrips",
      "metroStationEntries",
      "metroPassengerTurnover",
      "metroPassengerIntensity",
      "metroPassengerFlowDensity",
      "metroMaxDailyLineTrips",
      "metroMaxDailyStationTrips"
    ],
    "regions": [
      110000,
      310000,
      120000,
      500000,
      440100,
      440300,
      420100,
      320100,
      210100,
      220100,
      210200,
      510100,
      610100,
      230100,
      320500,
      410100,
      530100,
      330100,
      440600,
      430100,
      330200,
      320200,
      360100,
      620100,
      370200,
      320800,
      350100,
      441900,
      450100,
      340100,
      130100,
      520100,
      350200,
      650100,
      330300,
      370100,
      320400,
      320300,
      150100,
      620500,
      460200,
      140100,
      430200,
      511500,
      410300,
      330400,
      330600,
      532600,
      340200,
      350700,
      330700,
      320600,
      331000,
      420200,
      320900,
      532500,
      341100,
      411000
    ]
  },
  "turnover": {
    "label": "历年周转",
    "period": "2019—2025 年",
    "family": "transport",
    "level": "province",
    "points": false,
    "scope": null,
    "summaryId": 100000,
    "defaultKey": "roadPassengerTurnover2025",
    "keys": [
      "roadPassengerTurnover2019",
      "waterPassengerTurnover2019",
      "roadFreightTurnover2019",
      "waterFreightTurnover2019",
      "roadPassengerTurnover2020",
      "waterPassengerTurnover2020",
      "roadFreightTurnover2020",
      "waterFreightTurnover2020",
      "roadPassengerTurnover2021",
      "waterPassengerTurnover2021",
      "roadFreightTurnover2021",
      "waterFreightTurnover2021",
      "roadPassengerTurnover2022",
      "waterPassengerTurnover2022",
      "roadFreightTurnover2022",
      "waterFreightTurnover2022",
      "roadPassengerTurnover2023",
      "waterPassengerTurnover2023",
      "roadFreightTurnover2023",
      "waterFreightTurnover2023",
      "roadPassengerTurnover2024",
      "waterPassengerTurnover2024",
      "roadFreightTurnover2024",
      "waterFreightTurnover2024",
      "roadPassengerTurnover2025",
      "waterPassengerTurnover2025",
      "roadFreightTurnover2025",
      "waterFreightTurnover2025"
    ],
    "regions": []
  },
  "railOperations": {
    "label": "分省铁路",
    "period": "2024—2025 年全年",
    "family": "transport",
    "level": "province",
    "points": false,
    "scope": null,
    "summaryId": 100000,
    "defaultKey": "railFreightVolume2025",
    "keys": [
      "railPassengerVolume2024",
      "railPassengerVolume2025",
      "railPassengerTurnover2024",
      "railPassengerTurnover2025",
      "railFreightVolume2024",
      "railFreightVolume2025",
      "railFreightTurnover2024",
      "railFreightTurnover2025"
    ],
    "regions": []
  },
  "express": {
    "label": "分省快递",
    "period": "2022—2025 年",
    "family": "transport",
    "level": "province",
    "points": false,
    "scope": null,
    "summaryId": 100000,
    "defaultKey": "expressVolume2025",
    "keys": [
      "expressVolume2022",
      "expressRevenue2022",
      "expressVolumeYoY2022",
      "expressRevenueYoY2022",
      "expressVolume2023",
      "expressRevenue2023",
      "expressVolumeYoY2023",
      "expressRevenueYoY2023",
      "expressVolume2024",
      "expressRevenue2024",
      "expressVolumeYoY2024",
      "expressRevenueYoY2024",
      "expressVolume2025",
      "expressRevenue2025",
      "expressVolumeYoY2025",
      "expressRevenueYoY2025"
    ],
    "regions": []
  },
  "expressCities": {
    "label": "快递城市",
    "period": "2025 年 · 榜单城市",
    "family": "transport",
    "level": "city",
    "points": true,
    "scope": null,
    "summaryId": null,
    "defaultKey": "expressCityProcessed",
    "keys": [
      "expressCityRevenue",
      "expressCityProcessed"
    ],
    "regions": [
      310000,
      320100,
      440100,
      370200,
      440300,
      210100,
      330700,
      131000,
      330100,
      360100,
      441900,
      370100,
      320500,
      442000,
      110000,
      320200,
      510100,
      371300,
      410100,
      350200,
      445200,
      320600,
      420100,
      530100,
      440600,
      350100,
      120000,
      441300,
      440500,
      230100,
      500000,
      450100,
      330400,
      331000,
      330200,
      130500,
      350500,
      320400,
      430100,
      130900,
      610100,
      330600,
      130600,
      411400,
      130100,
      320300,
      330300,
      220100,
      340100,
      370700,
      610400
    ]
  }
};

const transportMetricNotes = {
  "roadPassengerTrips": "2025 年 1—12 月累计量和同比来自交通运输部年度运输量原表。全国及分省按表保留，空格记为 null。",
  "roadPassengerTripsYoyPct": "2025 年 1—12 月累计量和同比来自交通运输部年度运输量原表。全国及分省按表保留，空格记为 null。",
  "waterPassengerTrips": "2025 年 1—12 月累计量和同比来自交通运输部年度运输量原表。全国及分省按表保留，空格记为 null。",
  "waterPassengerTripsYoyPct": "2025 年 1—12 月累计量和同比来自交通运输部年度运输量原表。全国及分省按表保留，空格记为 null。",
  "roadFreightTons": "2025 年 1—12 月累计量和同比来自交通运输部年度运输量原表。全国及分省按表保留，空格记为 null。",
  "roadFreightTonsYoyPct": "2025 年 1—12 月累计量和同比来自交通运输部年度运输量原表。全国及分省按表保留，空格记为 null。",
  "waterFreightTons": "2025 年 1—12 月累计量和同比来自交通运输部年度运输量原表。全国及分省按表保留，空格记为 null。",
  "waterFreightTonsYoyPct": "2025 年 1—12 月累计量和同比来自交通运输部年度运输量原表。全国及分省按表保留，空格记为 null。",
  "portCargoTons": "2025 年全年累计。全国直接取原表发布值。21 个省区市有沿海或内河省级行，省级合计按已列报分组求和。",
  "portForeignTradeCargoTons": "2025 年全年累计。全国直接取原表发布值。21 个省区市有沿海或内河省级行，省级合计按已列报分组求和。",
  "portContainerTeu": "2025 年全年累计。全国直接取原表发布值。21 个省区市有沿海或内河省级行，省级合计按已列报分组求和。",
  "coastalPortCargoTons": "2025 年全年累计。全国直接取原表发布值。21 个省区市有沿海或内河省级行，省级合计按已列报分组求和。",
  "coastalPortForeignTradeCargoTons": "2025 年全年累计。全国直接取原表发布值。21 个省区市有沿海或内河省级行，省级合计按已列报分组求和。",
  "coastalPortContainerTeu": "2025 年全年累计。全国直接取原表发布值。21 个省区市有沿海或内河省级行，省级合计按已列报分组求和。",
  "inlandPortCargoTons": "2025 年全年累计。全国直接取原表发布值。21 个省区市有沿海或内河省级行，省级合计按已列报分组求和。",
  "inlandPortForeignTradeCargoTons": "2025 年全年累计。全国直接取原表发布值。21 个省区市有沿海或内河省级行，省级合计按已列报分组求和。",
  "inlandPortContainerTeu": "2025 年全年累计。全国直接取原表发布值。21 个省区市有沿海或内河省级行，省级合计按已列报分组求和。",
  "metroOperatingLengthKm": "2025 年协会全制式城市轨道交通统计。城市点使用主要行政区标签位置，表示运营统计城市。",
  "metroSubwayLengthKm": "2025 年协会全制式城市轨道交通统计。城市点使用主要行政区标签位置，表示运营统计城市。",
  "metroRegionalRapidLengthKm": "2025 年协会全制式城市轨道交通统计。城市点使用主要行政区标签位置，表示运营统计城市。",
  "metroTramLengthKm": "2025 年协会全制式城市轨道交通统计。城市点使用主要行政区标签位置，表示运营统计城市。",
  "metroUndergroundLengthKm": "2025 年协会全制式城市轨道交通统计。城市点使用主要行政区标签位置，表示运营统计城市。",
  "metroGroundLengthKm": "2025 年协会全制式城市轨道交通统计。城市点使用主要行政区标签位置，表示运营统计城市。",
  "metroElevatedLengthKm": "2025 年协会全制式城市轨道交通统计。城市点使用主要行政区标签位置，表示运营统计城市。",
  "metroStationCount": "2025 年协会全制式城市轨道交通统计。城市点使用主要行政区标签位置，表示运营统计城市。",
  "metroTransferStationCount": "2025 年协会全制式城市轨道交通统计。城市点使用主要行政区标签位置，表示运营统计城市。",
  "metroYardCount": "2025 年协会全制式城市轨道交通统计。城市点使用主要行政区标签位置，表示运营统计城市。",
  "metroPassengerTrips": "2025 年协会全制式城市轨道交通统计。城市点使用主要行政区标签位置，表示运营统计城市。",
  "metroDailyPassengerTrips": "2025 年协会全制式城市轨道交通统计。城市点使用主要行政区标签位置，表示运营统计城市。",
  "metroStationEntries": "2025 年协会全制式城市轨道交通统计。城市点使用主要行政区标签位置，表示运营统计城市。",
  "metroPassengerTurnover": "2025 年协会全制式城市轨道交通统计。城市点使用主要行政区标签位置，表示运营统计城市。",
  "metroPassengerIntensity": "2025 年协会全制式城市轨道交通统计。城市点使用主要行政区标签位置，表示运营统计城市。",
  "metroPassengerFlowDensity": "2025 年协会全制式城市轨道交通统计。城市点使用主要行政区标签位置，表示运营统计城市。",
  "metroMaxDailyLineTrips": "2025 年协会全制式城市轨道交通统计。城市点使用主要行政区标签位置，表示运营统计城市。",
  "metroMaxDailyStationTrips": "2025 年协会全制式城市轨道交通统计。城市点使用主要行政区标签位置，表示运营统计城市。",
  "roadPassengerTurnover2019": "2024 年起公路营业性客运统计口径调整，纳入班车包车、公交城际城乡、出租汽车城际城乡客运，旅客周转量口径相应变化。",
  "waterPassengerTurnover2019": "截至 2026 年 11 月 27 日，国家数据公开查询覆盖 2019—2025 年的 31 个省区市。全国行另取同库全国年度原值。",
  "roadFreightTurnover2019": "2019 年道路货物运输专项调查调整公路货物周转量口径，2019 年与 2018 年不可直接比较。",
  "waterFreightTurnover2019": "截至 2026 年 11 月 27 日，国家数据公开查询覆盖 2019—2025 年的 31 个省区市。全国行另取同库全国年度原值。",
  "roadPassengerTurnover2020": "2024 年起公路营业性客运统计口径调整，纳入班车包车、公交城际城乡、出租汽车城际城乡客运，旅客周转量口径相应变化。",
  "waterPassengerTurnover2020": "截至 2026 年 11 月 27 日，国家数据公开查询覆盖 2019—2025 年的 31 个省区市。全国行另取同库全国年度原值。",
  "roadFreightTurnover2020": "2019 年道路货物运输专项调查调整公路货物周转量口径，2019 年与 2018 年不可直接比较。",
  "waterFreightTurnover2020": "截至 2026 年 11 月 27 日，国家数据公开查询覆盖 2019—2025 年的 31 个省区市。全国行另取同库全国年度原值。",
  "roadPassengerTurnover2021": "2024 年起公路营业性客运统计口径调整，纳入班车包车、公交城际城乡、出租汽车城际城乡客运，旅客周转量口径相应变化。",
  "waterPassengerTurnover2021": "截至 2026 年 11 月 27 日，国家数据公开查询覆盖 2019—2025 年的 31 个省区市。全国行另取同库全国年度原值。",
  "roadFreightTurnover2021": "2019 年道路货物运输专项调查调整公路货物周转量口径，2019 年与 2018 年不可直接比较。",
  "waterFreightTurnover2021": "截至 2026 年 11 月 27 日，国家数据公开查询覆盖 2019—2025 年的 31 个省区市。全国行另取同库全国年度原值。",
  "roadPassengerTurnover2022": "2024 年起公路营业性客运统计口径调整，纳入班车包车、公交城际城乡、出租汽车城际城乡客运，旅客周转量口径相应变化。",
  "waterPassengerTurnover2022": "截至 2026 年 11 月 27 日，国家数据公开查询覆盖 2019—2025 年的 31 个省区市。全国行另取同库全国年度原值。",
  "roadFreightTurnover2022": "2019 年道路货物运输专项调查调整公路货物周转量口径，2019 年与 2018 年不可直接比较。",
  "waterFreightTurnover2022": "截至 2026 年 11 月 27 日，国家数据公开查询覆盖 2019—2025 年的 31 个省区市。全国行另取同库全国年度原值。",
  "roadPassengerTurnover2023": "2024 年起公路营业性客运统计口径调整，纳入班车包车、公交城际城乡、出租汽车城际城乡客运，旅客周转量口径相应变化。",
  "waterPassengerTurnover2023": "截至 2026 年 11 月 27 日，国家数据公开查询覆盖 2019—2025 年的 31 个省区市。全国行另取同库全国年度原值。",
  "roadFreightTurnover2023": "2019 年道路货物运输专项调查调整公路货物周转量口径，2019 年与 2018 年不可直接比较。",
  "waterFreightTurnover2023": "截至 2026 年 11 月 27 日，国家数据公开查询覆盖 2019—2025 年的 31 个省区市。全国行另取同库全国年度原值。",
  "roadPassengerTurnover2024": "2024 年起公路营业性客运统计口径调整，纳入班车包车、公交城际城乡、出租汽车城际城乡客运，旅客周转量口径相应变化。",
  "waterPassengerTurnover2024": "截至 2026 年 11 月 27 日，国家数据公开查询覆盖 2019—2025 年的 31 个省区市。全国行另取同库全国年度原值。",
  "roadFreightTurnover2024": "2019 年道路货物运输专项调查调整公路货物周转量口径，2019 年与 2018 年不可直接比较。",
  "waterFreightTurnover2024": "截至 2026 年 11 月 27 日，国家数据公开查询覆盖 2019—2025 年的 31 个省区市。全国行另取同库全国年度原值。",
  "roadPassengerTurnover2025": "2024 年起公路营业性客运统计口径调整，纳入班车包车、公交城际城乡、出租汽车城际城乡客运，旅客周转量口径相应变化。",
  "waterPassengerTurnover2025": "截至 2026 年 11 月 27 日，国家数据公开查询覆盖 2019—2025 年的 31 个省区市。全国行另取同库全国年度原值。",
  "roadFreightTurnover2025": "2019 年道路货物运输专项调查调整公路货物周转量口径，2019 年与 2018 年不可直接比较。",
  "waterFreightTurnover2025": "截至 2026 年 11 月 27 日，国家数据公开查询覆盖 2019—2025 年的 31 个省区市。全国行另取同库全国年度原值。",
  "railPassengerVolume2024": "全行业铁路分地区统计。",
  "railPassengerVolume2025": "全行业铁路分地区统计。",
  "railPassengerTurnover2024": "全行业铁路。运输量与运距的乘积之和。",
  "railPassengerTurnover2025": "全行业铁路。运输量与运距的乘积之和。",
  "railFreightVolume2024": "全行业铁路分地区统计。",
  "railFreightVolume2025": "全行业铁路分地区统计。",
  "railFreightTurnover2024": "全行业铁路。运输量与运距的乘积之和。",
  "railFreightTurnover2025": "全行业铁路。运输量与运距的乘积之和。",
  "expressVolume2022": "按快递业务量原表列示，包含同城、异地及国际/港澳台分类。",
  "expressRevenue2022": "以亿元比较。2022 和 2023 年原表以万元计，按原公布精度换算。",
  "expressVolumeYoY2022": "采用官方同比。部分企业业务统计口径会调整，原报增速按可比口径计算。",
  "expressRevenueYoY2022": "采用官方同比。部分企业业务统计口径会调整，原报增速按可比口径计算。",
  "expressVolume2023": "按快递业务量原表列示，包含同城、异地及国际/港澳台分类。",
  "expressRevenue2023": "以亿元比较。2022 和 2023 年原表以万元计，按原公布精度换算。",
  "expressVolumeYoY2023": "采用官方同比。部分企业业务统计口径会调整，原报增速按可比口径计算。",
  "expressRevenueYoY2023": "采用官方同比。部分企业业务统计口径会调整，原报增速按可比口径计算。",
  "expressVolume2024": "2024 年原表的亿件换算为万件，保留原表公布精度。",
  "expressRevenue2024": "以亿元比较。2022 和 2023 年原表以万元计，按原公布精度换算。",
  "expressVolumeYoY2024": "采用官方同比。部分企业业务统计口径会调整，原报增速按可比口径计算。",
  "expressRevenueYoY2024": "采用官方同比。部分企业业务统计口径会调整，原报增速按可比口径计算。",
  "expressVolume2025": "按快递业务量原表列示，包含同城、异地及国际/港澳台分类。",
  "expressRevenue2025": "以亿元比较。2022 和 2023 年原表以万元计，按原公布精度换算。",
  "expressVolumeYoY2025": "采用官方同比。部分企业业务统计口径会调整，原报增速按可比口径计算。",
  "expressRevenueYoY2025": "采用官方同比。部分企业业务统计口径会调整，原报增速按可比口径计算。",
  "expressCityRevenue": "公布范围为快递业务收入前 50 城市。",
  "expressCityProcessed": "快递处理量为快递业务量与快递投递量之和。公布范围为该指标的前 50 城市。"
};

