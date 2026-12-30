import type { Lang } from "../site.ts"

export type GameCopy = {
  name: string
  /** Search title, without the site name. */
  title: string
  tagline: string
  description: string
  controls: readonly string[]
  howTo: readonly string[]
  tips: readonly string[]
}

/**
 * Pages, cards, share images, the sitemap and llms.txt all come from this list.
 * src/games/<slug>/ holds play.ts (the PlayModule) and thumbnail.svg.
 */
export type GameEntry = {
  slug: string
  /** Length of one run, or null when the run ends by overflowing. */
  seconds: number | null
  color: string
  copy: Record<Lang, GameCopy>
}

export const GAMES: readonly GameEntry[] = [
  {
    slug: "split-blade",
    seconds: null,
    color: "#ff9fb2",
    copy: {
      ja: {
        name: "斬撃分裂",
        title: "斬撃分裂: スライムを斬って弾く連鎖アクション",
        tagline: "大きなスライムを真っ二つに斬り、飛んだ破片を同じ仲間にぶつけて連鎖させる",
        description:
          "スライムを指でなぞって真っ二つに斬り、左右へ飛んだ破片を同じ大きさの仲間にぶつけて合体させる無料ブラウザゲーム。スマホでも PC でもインストールなしで遊べます。",
        controls: ["なぞって斬る", "連鎖アクション"],
        howTo: [
          "スライムを横切るように、指かマウスでなぞって離します。1 段階小さい 2 匹に分かれ、斬った線の両側へ飛びます。",
          "同じ大きさの 2 匹が触れると合体して、1 段階大きくなります。続けて合体すると連鎖になり、得点が増えます。",
          "上から次々に降ってきます。赤い点線より上に 2.5 秒とどまると終了です。",
        ],
        tips: [
          "刃は 3 回分あります。使った刃は時間がたつと戻り、合体させるとすぐに 1 回分戻ります。",
          "狙っている間に出る黄色い矢印は、その向きに合体できる相手がいる合図です。",
          "いちばん小さいスライムは斬れません。同じ斬撃で分かれた 2 匹が元に戻っても、得点は入りません。",
          "最大まで育つと爆発して、周りのスライムを吹き飛ばします。",
        ],
      },
      en: {
        name: "Split Blade",
        title: "Split Blade: Slice Slimes and Chain Merges",
        tagline: "Slice a big slime in two and shoot the halves into their matches",
        description:
          "A free browser game: swipe to slice a slime in two, then let the flying halves merge with slimes of the same size. Plays on phones and computers, no install.",
        controls: ["Swipe to slice", "Chain action"],
        howTo: [
          "Swipe across a slime with a finger or the mouse, then release. It splits into two slimes one size smaller, which fly to both sides of the cut.",
          "Two slimes of the same size merge into a bigger one when they touch. Merges in quick succession make a chain and score more.",
          "New slimes keep falling. The game ends when one stays above the red dashed line for 2.5 seconds.",
        ],
        tips: [
          "You have 3 blades. A used blade comes back after a while, or at once when you make a merge.",
          "A yellow arrow while you aim means a half will hit a slime it can merge with.",
          "The smallest slimes cannot be sliced, and two halves of the same cut score nothing when they merge back.",
          "A slime that reaches the largest size explodes and blows the others away.",
        ],
      },
    },
  },
  {
    slug: "ice-fishing",
    seconds: 60,
    color: "#8fd8f5",
    copy: {
      ja: {
        name: "氷割り一本釣り",
        title: "氷割り一本釣り: 60 秒の巨大魚フィッシング",
        tagline: "同じ魚に当てて獲物を育て、氷の穴を割り広げて大物を釣り上げる 60 秒勝負",
        description:
          "糸の先の魚を同じ種類の魚に当てて大きく育て、氷の穴を割り広げながら釣り上げる 60 秒の無料ブラウザゲーム。スマホでも PC でもインストールなしで遊べます。",
        controls: ["長押しで潜る", "60 秒スコアアタック"],
        howTo: [
          "画面を長押しすると糸が潜り、離すとその深さから巻き上げます。",
          "巻き上げている間は左右に動かせます。糸の先と同じ魚に当てると、1 段階大きい魚になります。",
          "穴の幅に収まる魚なら釣り上げて得点になります。大きすぎる魚は氷にぶつかって穴を割り広げ、1 段階小さくなって水中へ戻ります。",
        ],
        tips: [
          "氷を割った直後の糸はほつれています。次も太すぎる魚を引っかけると糸が切れるので、大きさに注意してください。",
          "氷を割ると黄金の魚が現れます。同じ大きさのうちに当てると、釣ったときの得点が増えます。",
          "自分より大きい魚に当たると横へ弾かれ、小さい魚は押しのけて進めます。",
          "キーボードでは、スペースキーで潜り、左右の矢印キーで動かせます。",
        ],
      },
      en: {
        name: "Ice Hole Fishing",
        title: "Ice Hole Fishing: Land a Giant in 60 Seconds",
        tagline: "Grow your catch on matching fish and smash the ice hole wider in 60 seconds",
        description:
          "A free 60-second browser game: steer your catch into matching fish to grow it, smash the ice hole wider, and land a giant. Plays on phones and computers, no install.",
        controls: ["Hold to dive", "60-second score attack"],
        howTo: [
          "Hold the screen to let the line dive. Release to reel in from that depth.",
          "Slide left and right while reeling. Touch a fish that matches your catch to turn it into the next bigger fish.",
          "A fish that fits the hole is landed and scores. A fish that is too big hits the ice, cracks the hole wider, and drops back one size smaller.",
        ],
        tips: [
          "The line is frayed right after it cracks the ice. It snaps if your next fish is too big as well, so watch the size.",
          "Cracking the ice brings out a golden fish. Match it while your catch is the same size to score more.",
          "Bigger fish knock you sideways. Smaller fish are pushed out of the way.",
          "On a keyboard, dive with Space and steer with the left and right arrow keys.",
        ],
      },
    },
  },
  {
    slug: "cork-pull",
    seconds: null,
    color: "#8fe0c8",
    copy: {
      ja: {
        name: "栓抜き崩落",
        title: "栓抜き崩落: 1 匹抜いて山を崩す連鎖パズル",
        tagline: "大きなスライムを支える小さな栓を 1 つ抜いて、山ごと連鎖合体させる",
        description:
          "V 字の鉢に積まれた山から小さなスライムを抜き取り、支えを失った大きな仲間を転がして連鎖合体させる無料ブラウザゲーム。スマホでも PC でもインストールなしで遊べます。",
        controls: ["タップで抜く", "物理パズル"],
        howTo: [
          "白い輪が付いた小さなスライムをタップすると、山から抜けて上の手元に入ります。",
          "もう一度タップすると、手元のスライムをその位置へ落とせます。",
          "同じ大きさの 2 匹が触れると合体して大きくなります。赤い点線より上に 2.5 秒とどまると終了です。",
        ],
        tips: [
          "火花が出ている 2 匹は、あと少しで触れる組です。間に挟まった小さなスライムを抜くと合体します。",
          "抜けるのは小さい 2 種類だけです。大きいスライムは、支えを抜いて転がします。",
          "手元に入るのは 1 匹だけです。同じ大きさの仲間の真上に落とすと、無駄なく合体できます。",
          "最大まで育つと爆発して、周りのスライムを吹き飛ばします。",
        ],
      },
      en: {
        name: "Cork Pull",
        title: "Cork Pull: Pull One Slime, Collapse the Pile",
        tagline: "Pull out the tiny cork that holds the big slimes apart and let the pile merge",
        description:
          "A free physics puzzle for the browser: pull a small slime out of a V-shaped bowl and let the big ones roll together into chain merges. Plays on any device, no install.",
        controls: ["Tap to pull", "Physics puzzle"],
        howTo: [
          "Tap a small slime with a white ring to pull it out of the pile. It moves to the pocket at the top.",
          "Tap again to drop it from the pocket at that position.",
          "Two slimes of the same size merge into a bigger one when they touch. The game ends when one stays above the red dashed line for 2.5 seconds.",
        ],
        tips: [
          "Sparks mark a pair that almost touches. Pull the small slime between them to merge the pair.",
          "Only the two smallest sizes come out. Move bigger slimes by taking away what holds them.",
          "The pocket holds one slime. Drop it right above a match so that it merges at once.",
          "A slime that reaches the largest size explodes and blows the others away.",
        ],
      },
    },
  },
]

export const findGame = (slug: string | null): GameEntry | undefined =>
  GAMES.find((game) => game.slug === slug)
