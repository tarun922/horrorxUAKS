# uaks/multi: several models, one task

**Set your agent's model to `uaks/multi` and two or three models work on the same request.**

1. **Propose.** Each model works in parallel with its own job: solve it, hunt for breakage, keep it simple.
2. **Lead.** One lead model reads the proposals and writes the answer. Only the lead can call tools, so two models never edit your files at once.
3. **Fallback.** If a finished answer is cut off, or the lead fails, a complete proposal is returned instead (requests without tools).

Models are consulted when the latest message is from you, not on each tool step. Once the first proposal arrives, the others get `waitSeconds` to finish.

Set up the models, lead and wait time at `/ui/auto`. A request costs up to four model calls. UAKS does not run or test the code, so review it as you would any model output.
