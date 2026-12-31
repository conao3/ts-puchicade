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
 * src/games/<slug>/ holds play.ts (the PlayModule) and thumbnail.webp.
 */
export type GameEntry = {
  slug: string
  /** Length of one run, or null when the run ends by overflowing. */
  seconds: number | null
  /** The highest stage that the game has. The ranking accepts nothing above it. */
  maxStage: number
  color: string
  copy: Record<Lang, GameCopy>
}

export const GAMES: readonly GameEntry[] = [
  {
    slug: "split-blade",
    seconds: null,
    maxStage: 7,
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
          "狙っている間に出る黄色い矢印は、その向きに合体できる相手がいる合図です。両側とも金色の二重矢印なら、斬ると 150 点と刃 1 回分が入ります。",
          "合体した直後のスライムは、一瞬だけ金色に輝きます。その間に斬ると、100 点と刃 1 回分が入ります。",
          "赤い点線の近くで合体させると得点が 1.5 倍、星が回るスライムを合体させると 3 倍になります。",
          "いちばん小さいスライムは斬れません。同じ斬撃で分かれた 2 匹が元に戻っても、得点は入りません。",
          "最大まで育てて爆発させるか、5 連鎖させるとフィーバーです。6 秒間は得点が 2 倍になり、斬っても刃が減りません。",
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
          "Swipe across a slime with a finger or mouse, then release. It splits into two slimes one size smaller, which fly to both sides of the cut.",
          "Two slimes of the same size merge into a bigger one when they touch. Quick merges in a row make a chain and score more.",
          "New slimes keep falling. The game ends when one stays above the red dashed line for 2.5 seconds.",
        ],
        tips: [
          "You have 3 blades. A used blade comes back over time, or right away when you merge.",
          "A yellow arrow while you aim means a half will hit a slime it can merge with. Golden double arrows on both sides mean the cut pays 150 points and gives a blade back.",
          "A slime that has just merged shines gold for a moment. Slice it in that moment for 100 points and a blade.",
          "Merges near the red dashed line score 1.5 times as much, and merging a slime with circling stars scores 3 times as much.",
          "The smallest slimes cannot be sliced, and two halves of the same cut score nothing when they merge back together.",
          "Explode a slime of the largest size, or make a chain of 5, to start a fever. For 6 seconds, scores double and cuts use no blades.",
        ],
      },
    },
  },
  {
    slug: "ice-fishing",
    seconds: 60,
    maxStage: 6,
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
          "穴の幅に収まる魚は、そのまま釣れて得点になります。穴より 1 段階だけ大きい魚なら、氷を割って穴を広げ、そのまま釣り上げます。2 段階以上大きいと、穴は広がりますが糸が切れて得点になりません。",
        ],
        tips: [
          "穴の縁の色で結果が分かります。緑はそのまま釣れる、金色は氷を割って釣れる、赤は糸が切れる合図です。金色になったら、同じ魚を避けて穴へ向かいましょう。",
          "氷を割って釣ると、得点の倍率が 1 つ増えます。穴が広がるほど、糸の先に付くエサの魚も大きくなります。",
          "水中の光る帯の中で離すとナイスキャストです。得点の倍率が 1 つ増え、巻き上げる間は近くの同じ魚が寄ってきます。",
          "自分より大きい魚に当たると横へ弾かれます。赤く光って「!」が付いた魚は、もうすぐぶつかる合図です。小さい魚は押しのけて進め、少し得点も入ります。",
          "糸が切れると、逃げた大物が黄金に輝いて氷の下を泳ぎます。穴の縁が緑のうちに同じ大きさで当てると、得点の倍率が 1 つ増えます。",
          "12 秒以内に続けて釣ると、得点が最大 2 倍まで増えます。3 匹続けるか大物を釣ると、6 秒間は大きい魚にも弾かれません。",
          "虹色に光る宝の魚に当てると、得点が増えて残り時間も 5 秒増えます。",
          "キーボードでは、スペースキーで潜り、左右の矢印キーで動かせます。",
        ],
      },
      en: {
        name: "Ice Hole Fishing",
        title: "Ice Hole Fishing: Land a Giant Fish in 60 Seconds",
        tagline: "Match fish to grow your catch and smash the ice hole wider in 60 seconds",
        description:
          "A free 60-second browser game: steer your catch into matching fish to grow it, smash the ice hole wider, and land a giant. Plays on phones and computers, no install.",
        controls: ["Hold to dive", "60-second score attack"],
        howTo: [
          "Hold the screen to let the line dive. Release to reel in from that depth.",
          "Slide left and right while reeling. Touch a fish that matches your catch to turn it into the next bigger fish.",
          "A fish that fits the hole is landed and scores. A fish one size bigger than the hole smashes the ice wider and is landed too. A fish two or more sizes bigger also cracks the ice, but the line snaps and you score nothing.",
        ],
        tips: [
          "The color at the edge of the hole tells you what will happen: green lands the fish, gold smashes the ice, and red snaps the line. Once it turns gold, dodge matching fish and head for the hole.",
          "Smashing the ice adds 1 to the score multiplier of that catch. The wider the hole, the bigger the bait fish on your line.",
          "Release inside the glowing band of water for a perfect cast. It adds 1 to the multiplier, and matching fish nearby swim toward your line while you reel.",
          "Bigger fish knock you sideways. A red glow and an exclamation mark mean one is about to hit. Smaller fish are pushed out of the way for a few extra points.",
          "When the line snaps, the giant that got away swims under the ice and shines gold. Match it at the same size while the edge of the hole is still green to add 1 to the multiplier.",
          "Land fish within 12 seconds of each other to score up to 2 times as much. Land 3 in a row, or one giant, and bigger fish cannot stop you for 6 seconds.",
          "Match a treasure fish with rainbow sparkles to boost your score and gain 5 seconds.",
          "On a keyboard, dive with Space and steer with the left and right arrow keys.",
        ],
      },
    },
  },
  {
    slug: "cork-pull",
    seconds: null,
    maxStage: 7,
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
          "小さいスライムをタップすると、山から抜けて上の手元に入ります。抜けるスライムは、頭の上がきらりと光っています。",
          "もう一度タップすると、手元のスライムをその位置へ落とせます。押したまま動かすか、マウスを動かすと、落ちる列が見えます。",
          "同じ大きさの 2 匹が触れると合体して大きくなります。赤い点線より上に 2.5 秒とどまると終了です。",
        ],
        tips: [
          "金色に輝いて上向きの矢印が出ているスライムは、同じ大きさの 2 匹を隔てる栓です。抜くと周りが吸い寄せられ、その 2 匹が合体しやすくなります。",
          "ふだん抜けるのは小さい 2 種類だけです。大きいスライムは、支えを抜いて転がします。",
          "手元に入るのは 1 匹だけです。落とす列が金色になる位置で落とし、すぐに合体させると得点が 1.5 倍になります。",
          "抜いた勢いで 2 連鎖以上させると、手元のスライムがスターに変わります。落としてすぐに合体させれば、スターの 3 倍と 1.5 倍が重なります。",
          "赤い点線の近くで合体させると得点が 1.5 倍、星が回るスライムを合体させると 3 倍になります。",
          "最大まで育てて爆発させるか、5 連鎖させるとフィーバーです。6 秒間は得点が 2 倍になり、3 番目に小さいスライムも抜けます。",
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
          "Tap a small slime to pull it out of the pile and into the pocket at the top. Slimes that can be pulled have a gleam of light on their heads.",
          "Tap again to drop it there. Hold and slide, or move the mouse, to see where it will fall.",
          "Two slimes of the same size merge into a bigger one when they touch. The game ends when one stays above the red dashed line for 2.5 seconds.",
        ],
        tips: [
          "A slime with a golden glow and an arrow pointing up is a cork that keeps two of the same size apart. Pull it, and the pile is sucked in and pushes the pair together.",
          "Normally only the two smallest sizes can be pulled. Move bigger slimes by taking away what holds them.",
          "The pocket holds one slime. Drop it where the column turns gold, and a quick merge scores 1.5 times as much.",
          "If your pull sets off a chain of 2 or more, the slime in the pocket turns into a star. Drop it on a match right away to score 3 times as much for the star and 1.5 times on top.",
          "Merges near the red dashed line score 1.5 times as much, and merging a slime with circling stars scores 3 times as much.",
          "Explode a slime of the largest size, or make a chain of 5, to start a fever. For 6 seconds, scores double and the third smallest size can be pulled too.",
        ],
      },
    },
  },
]

export const findGame = (slug: string | null): GameEntry | undefined =>
  GAMES.find((game) => game.slug === slug)
