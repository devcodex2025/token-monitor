# Token Monitor — production brief for a 90-second product demo

Paste the brief below into your editor or use it as a ChatGPT prompt. Attach genuine screen recordings from the release you want to demonstrate.

## Prompt

Produce a **90-second, 1920×1080, 30 fps product demo** for Token Monitor, a CoinGecko-powered Solana analytics workspace built for the Superteam Long Tail Hackathon track *Analytics, Data and Media with CoinGecko Data*. The audience is hackathon judges and prospective Solana researchers. Use English narration, clean English captions and the actual Token Monitor wordmark. Export an MP4 and an SRT. Start immediately with the product on screen.

Use genuine screen recordings for interface shots. Keep button labels, portfolio figures, chart data and the pricing page faithful to the recording. Use editing and motion graphics for cursor emphasis, callouts and transitions. Favor restrained zooms and leave enough time to read the JSON preview and price card. Use the app’s green theme first and briefly show its orange theme during the close. Use captions with sufficient contrast beside the interface controls.

| Time | Show | Voice-over |
| --- | --- | --- |
| 00:00–00:07 | Landing page, logo and the CoinGecko-backed market overview. | “Token Monitor brings Solana tokens and tokenized stocks into one research workspace.” |
| 00:07–00:16 | Open workspace search with Ctrl/⌘+K, find NVIDIA, then cycle the sidebar through expanded, mini and hidden states. | “Find a market by name or ticker and set the workspace to give your research more room.” |
| 00:16–00:27 | Open **My workspace** in a prepared demo account. Point to both portfolio cards, their separate virtual balances and the Watchlists, Price alerts and Smart Money links. | “Your workspace keeps stock and crypto simulations separate, together with your watchlists and alerts.” |
| 00:27–00:45 | Open **Tokenized stocks**. Download the example JSON, show the two stock entries, select the file, read the preview and press **Confirm simulated buys**. Show the actual resulting holdings. | “Use one JSON file to add several tokenized stock positions. Review the tickers and quantities, then confirm the batch using your virtual cash.” |
| 00:45–01:02 | Open **Solana tokens**, show a second JSON file with SOL and JUP mints, preview and confirm. Cut to **Holdings**, **History** and **Analytics**. | “The token portfolio accepts Solana mint addresses. After import, inspect your holdings, check the simulated trade history and track performance.” |
| 01:02–01:14 | Show **Pricing**, select Premium and show the monthly price. Optionally switch to Annual for the second figure. Hold the pricing card for at least five seconds. | “Batch JSON import is part of Premium. It’s priced at sixty USDC for thirty days, payable in TMR. The 365-day option is five hundred seventy-six USDC, paid upfront in TMR.” |
| 01:14–01:22 | Briefly show Smart Money recent activity, then switch from green to orange. | “Follow activity from the wallets you research, then return to a workspace set up the way you like.” |
| 01:22–01:30 | Logo, public URL and hackathon track. Optional quick shot of the footer coin toggle behind the end slate. | “Open Token Monitor and try paper trading on Solana market data.” |

**Exact pricing overlay**

- `Premium · Batch JSON import`
- `60 USDC / 30 days · payable in $TMR`
- `576 USDC / 365 days · payable in $TMR`

**Example stock file**

```json
[
  { "symbol": "NVDA", "quantity": "2" },
  { "symbol": "AAPL", "quantity": "1" }
]
```

**Example token file**

```json
[
  { "mint": "So11111111111111111111111111111111111111112", "quantity": "2" },
  { "mint": "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", "quantity": "25" }
]
```

Show the text **Simulated USD · Paper trading** during both imports. Use a clean demo account and mask identities, notifications, credentials and wallet balances. If a quote cannot be loaded during capture, record a fresh attempt and show the actual result. Keep the end card open long enough to read `token-monitor-2.vercel.app`. Use captions for pricing and key actions, and keep any voice-over claims aligned with the interface in the recording.

## X feed cut

Deliver a **55-second, 1080×1080 (1:1), 30 fps** edit alongside the full demo. Export MP4 with H.264 video and AAC audio under 512 MB, plus a matching SRT. Burn in concise English captions so the post works on mute. Reframe the actual interface for mobile viewing. Enlarge the JSON preview, the confirmation button and the holdings result. Keep captions clear of those details and check the final cut on a phone. [X video upload requirements](https://help.x.com/en/using-x/x-videos)

| Time | Show |
| --- | --- |
| 00:00–00:03 | Start on a real JSON import preview. Show the hook **One JSON file. Multiple paper trades.** |
| 00:03–00:19 | Show the tokenized-stock portfolio. Select the JSON file, read the quantities, confirm the simulated buys and show the resulting holdings. |
| 00:19–00:35 | Repeat for the Solana-token portfolio. Show one mint in the file and a readable symbol in Holdings. |
| 00:35–00:46 | Show the Premium card. Hold **60 USDC / 30 days · payable in $TMR** on screen for at least five seconds. If space permits, show **576 USDC / 365 days** below it. |
| 00:46–00:55 | Show the Token Monitor wordmark, **Try paper trading**, the site URL and the Superteam Long Tail hackathon credit. |

Keep **Simulated USD · Paper trading** visible during both imports. Make the call to action legible on a mobile screen.

## Model and editing workflow

Use **GPT-6.3 Astra** in ChatGPT Work or Codex with **High** reasoning, if it is available in your picker, to refine the narration, produce the subtitle file and draft the shot list from a screen recording. Edit and render the real capture in your video editor. Sora's web and app products and Sora API have been discontinued. [OpenAI model picker](https://help.openai.com/en/articles/20001354-choosing-a-model-in-chatgpt) · [Sora status](https://help.openai.com/en/articles/20001152-what-to-know-about-the-sora-discontinuation)
