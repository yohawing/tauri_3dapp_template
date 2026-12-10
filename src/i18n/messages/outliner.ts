const en = {
  outliner: "Outliner",
  assets: "Assets",
  panelTabs: "Outliner pages",
  add: "Add",
  moreActions: "More actions",
  search: "Search…",
  searchSceneNodes: "Search scene nodes",
  sceneNodes: "Scene nodes",
  expand: (label: string) => `Expand ${label}`,
  collapse: (label: string) => `Collapse ${label}`,
  show: (label: string) => `Show ${label}`,
  hide: (label: string) => `Hide ${label}`,
  toggleVisibility: "Toggle visibility",
  empty: "No scene nodes",
  noMatches: (query: string) => `No nodes match "${query}"`,
};

const ja = {
  outliner: "アウトライナー",
  assets: "アセット",
  panelTabs: "アウトライナーのページ",
  add: "追加",
  moreActions: "その他の操作",
  search: "検索…",
  searchSceneNodes: "シーンノードを検索",
  sceneNodes: "シーンノード",
  expand: (label: string) => `${label} を展開`,
  collapse: (label: string) => `${label} を折りたたむ`,
  show: (label: string) => `${label} を表示`,
  hide: (label: string) => `${label} を非表示`,
  toggleVisibility: "表示/非表示を切り替え",
  empty: "シーンノードがありません",
  noMatches: (query: string) => `「${query}」に一致するノードはありません`,
} satisfies typeof en;

export const outlinerMessages = { en, ja };
