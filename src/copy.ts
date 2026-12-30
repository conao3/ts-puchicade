import type { Lang } from "./site.ts"

const ja = {
  home: {
    heading: "すぐ遊べるブラウザミニゲーム集",
    title: "無料ブラウザミニゲーム集: インストールなしですぐ遊べる",
    description:
      "スライムを斬る連鎖アクション、60 秒の氷上釣り、山を崩す物理パズルなど、開いてすぐ遊べる無料のブラウザゲーム集。スマホでも PC でも、登録やインストールなしで遊べます。",
    lead: "開いたらすぐ始まる、1 回 1 分ほどの小さなゲームを並べています。スマホでも PC でも、登録やインストールなしで遊べます。",
    tagline: "スマホでも PC でも、開いて 1 秒で遊べます",
    games: "収録ゲーム",
    more: "同じ作者のゲーム",
  },
  pekora: {
    name: "ぺこらを探せ",
    tagline: "9x9 の盤面から隠れた場所を推理するロジックパズル",
    note: "Lean 4 で仮定法なしの一意解を形式証明した 9x9 ロジックパズルです。勘に頼らず、論理だけで解けます。",
    tags: ["ロジックパズル", "別サイト"],
    href: "https://pekopuzzle.conao3.com/",
  },
  best: "ベスト",
  play: "遊ぶ",
  langNav: "言語",
  langName: "日本語",
  blog: "ブログ",
  by: "by conao3",
  adLabel: "広告",
  bar: {
    back: "一覧",
    backLabel: "ゲーム一覧へ戻る",
    others: "ほかのゲーム",
    retry: "もう1回",
    seconds: (left: number) => `残り${left}秒`,
    danger: "危険",
    dangerLabel: "危険度",
    score: "スコア",
    stage: (stage: number) => `最高は ${stage} 段目`,
    canvas: "ゲーム画面",
    how: "遊び方",
    sound: "効果音",
    ghost: (points: string, ahead: boolean) =>
      `自己ベストの同じ時点より ${points} 点${ahead ? "上" : "下"}`,
  },
  result: {
    time: "時間切れ!",
    overflow: "あふれた!",
    best: "自己ベスト!",
    record: (score: string) => `ベスト ${score}`,
    gap: (points: string) => `ベストまであと ${points}`,
    gain: (points: string) => `+${points} 更新`,
    tie: "ベストに並んだ",
    stage: (stage: number, maxStage: number) => `${maxStage} 段中 ${stage} 段目まで到達`,
  },
  guide: {
    howTo: "遊び方",
    tips: "コツ",
    others: "ほかのゲーム",
    top: "ゲームに戻る",
  },
  footer: {
    bio: "バックエンドと Web 開発を中心に、OSS や開発ツールを制作しています。",
    nav: "作者の活動リンク",
    blog: "ブログ (Conao3 Notes)",
    portfolio: "ポートフォリオ",
    portfolioHref: "https://s.conao3.com/ja/portfolio/",
    privacy: "プライバシーポリシー",
    privacyHref: "https://s.conao3.com/ja/privacy/",
    tools: "公開ツール一覧",
    contributions: "OSS 貢献",
    contributionsHref: "https://s.conao3.com/ja/contributions/",
  },
}

export type Copy = typeof ja

const en: Copy = {
  home: {
    heading: "Bite-sized browser arcade games",
    title: "Free Bite-Sized Browser Games, No Install",
    description:
      "Free browser games that start right away: slice slimes to chain merges, fish through the ice for 60 seconds, or collapse a slime pile. No sign-up, no install.",
    lead: "Small games that start as soon as the page opens and take about a minute per run. Play on a phone or computer, with no sign-up and no install.",
    tagline: "Open a page and play in one second",
    games: "Games",
    more: "More from the same author",
  },
  pekora: {
    name: "Find Pekora",
    tagline: "Work out every hiding place on a 9x9 board",
    note: "A 9x9 logic puzzle with a formal proof in Lean 4: every board has exactly one solution, and you can reach it by logic alone, without guessing.",
    tags: ["Logic puzzle", "Separate site"],
    href: "https://pekopuzzle.conao3.com/?lang=en",
  },
  best: "Best",
  play: "Play",
  langNav: "Language",
  langName: "English",
  blog: "Blog",
  by: "by conao3",
  adLabel: "Advertisements",
  bar: {
    back: "Games",
    backLabel: "Back to all games",
    others: "Other games",
    retry: "Retry",
    seconds: (left) => `${left}s left`,
    danger: "Danger",
    dangerLabel: "Danger",
    score: "Score",
    stage: (stage) => `Highest stage: ${stage}`,
    canvas: "Game screen",
    how: "How to play",
    sound: "Sound",
    ghost: (points, ahead) =>
      `${points} points ${ahead ? "ahead of" : "behind"} your best run at this time`,
  },
  result: {
    time: "Time's up!",
    overflow: "Overflow!",
    best: "New best!",
    record: (score) => `Best ${score}`,
    gap: (points) => `${points} to best`,
    gain: (points) => `+${points} over your old best`,
    tie: "Tied your best",
    stage: (stage, maxStage) => `Reached stage ${stage} of ${maxStage}`,
  },
  guide: {
    howTo: "How to play",
    tips: "Tips",
    others: "Other games",
    top: "Back to the game",
  },
  footer: {
    bio: "Backend and web developer making open source software and developer tools.",
    nav: "Author links",
    blog: "Blog (Conao3 Notes)",
    portfolio: "Portfolio",
    portfolioHref: "https://s.conao3.com/en/portfolio/",
    privacy: "Privacy Policy",
    privacyHref: "https://s.conao3.com/en/privacy/",
    tools: "Public tools",
    contributions: "OSS contributions",
    contributionsHref: "https://s.conao3.com/en/contributions/",
  },
}

export const COPY: Record<Lang, Copy> = { ja, en }

export const formatScore = (score: number): string => score.toLocaleString("en-US")

const COMPACT = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 })
/** A signed number of at most 6 letters. */
export const formatDelta = (delta: number): string => {
  const size = Math.abs(delta)
  return `${delta < 0 ? "-" : "+"}${size < 10_000 ? formatScore(size) : COMPACT.format(size)}`
}
