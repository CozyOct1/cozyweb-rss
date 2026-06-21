import {
  beijingDialogMessages,
  fuyangDialogMessages,
  hangzhouDialogMessages,
  hefeiDialogMessages,
  shanghaiDialogMessages
} from './dialogs.js';

export const places = [
  {
    key: 'fuyang',
    page: 1,
    sectionId: 'page-2',
    overlayId: 'map-overlay',
    overlayClass: 'map-overlay',
    eyebrow: 'First Stop',
    title: 'Fuyang, Anhui',
    coordinates: '32.89°N, 115.81°E',
    chatLabel: 'Fuyang dialog',
    detailId: 'origin-detail',
    lat: 32.89,
    lon: 115.81,
    name: '安徽阜阳',
    enName: 'Fuyang, Anhui',
    intro: 'Ask me about Fuyang. I will answer one question at a time.',
    messages: fuyangDialogMessages
  },
  {
    key: 'hefei',
    page: 2,
    sectionId: 'page-3',
    overlayId: 'journey-overlay',
    overlayClass: 'journey-overlay',
    eyebrow: 'Second Stop',
    title: 'Hefei, Anhui',
    coordinates: '31.82°N, 117.25°E',
    chatLabel: 'Hefei dialog',
    detailId: 'hefei-detail',
    lat: 31.82,
    lon: 117.25,
    name: '安徽合肥',
    enName: 'Hefei, Anhui',
    intro: 'Ask me about Hefei. I will answer one question at a time.',
    messages: hefeiDialogMessages,
    logo: '/assets/images/hfut.png'
  },
  {
    key: 'hangzhou',
    page: 3,
    sectionId: 'page-4',
    overlayId: 'hangzhou-overlay',
    overlayClass: 'journey-overlay',
    eyebrow: 'Third Stop',
    title: 'Hangzhou, Zhejiang',
    coordinates: '30.27°N, 120.15°E',
    chatLabel: 'Hangzhou dialog',
    detailId: 'hangzhou-detail',
    lat: 30.27,
    lon: 120.15,
    name: '浙江杭州',
    enName: 'Hangzhou, Zhejiang',
    intro: 'Ask me about Hangzhou. I will answer one question at a time.',
    messages: hangzhouDialogMessages,
    logo: '/assets/images/zju.png'
  },
  {
    key: 'shanghai',
    page: 4,
    sectionId: 'page-5',
    overlayId: 'shanghai-overlay',
    overlayClass: 'journey-overlay',
    eyebrow: 'Fourth Stop',
    title: 'Yangpu, Shanghai',
    coordinates: '31.27°N, 121.52°E',
    chatLabel: 'Shanghai Yangpu dialog',
    detailId: 'shanghai-detail',
    lat: 31.27,
    lon: 121.52,
    name: '上海杨浦',
    enName: 'Yangpu, Shanghai',
    intro: 'Ask me about Yangpu. I will answer one question at a time.',
    messages: shanghaiDialogMessages,
    logo: '/assets/images/bilibili.png?v=20260621'
  },
  {
    key: 'beijing',
    page: 5,
    sectionId: 'page-6',
    overlayId: 'beijing-overlay',
    overlayClass: 'journey-overlay',
    eyebrow: 'Fifth Stop',
    title: 'Tongzhou, Beijing',
    coordinates: '39.90°N, 116.66°E',
    chatLabel: 'Beijing Tongzhou dialog',
    detailId: 'beijing-detail',
    lat: 39.90,
    lon: 116.66,
    name: '北京通州',
    enName: 'Tongzhou, Beijing',
    intro: 'Ask me about Tongzhou. I will answer one question at a time.',
    messages: beijingDialogMessages,
    logo: '/assets/images/jd.png'
  }
];

export const focusCity = places[0];
export const hefeiCity = places[1];
export const hangzhouCity = places[2];
export const shanghaiYangpuCity = places[3];
export const beijingTongzhouCity = places[4];

export const journeyRoutes = [
  [focusCity, hefeiCity],
  [hefeiCity, hangzhouCity],
  [hangzhouCity, shanghaiYangpuCity],
  [shanghaiYangpuCity, beijingTongzhouCity]
];

export const highlightCities = [
  { ...beijingTongzhouCity, dir: { dx: 200, dy: -150 } },
  { ...focusCity, dir: { dx: -235, dy: -50 } },
  { ...hefeiCity, dir: { dx: -255, dy: 70 } },
  { ...hangzhouCity, dir: { dx: 255, dy: 100 } },
  { ...shanghaiYangpuCity, dir: { dx: 285, dy: -15 } }
];

export const castleCities = [
  { ...focusCity, label: false },
  hefeiCity,
  hangzhouCity,
  { name: '上海', enName: 'Shanghai', lat: 31.27, lon: 121.52 },
  { name: '北京通州', enName: 'Tongzhou', lat: 39.90, lon: 116.66 },
  { name: '通州', enName: 'Tongzhou', lat: 39.90, lon: 116.66 }
];
