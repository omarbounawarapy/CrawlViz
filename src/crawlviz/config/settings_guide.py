"""The settings page's help text: one line per section, in page order, and the glossary.

`RuntimeConfig` publishes both in its JSON schema as `ui_sections` and `ui_glossary`.
"""

SECTION_GUIDE = [
    (
        "Scoring cascade",
        "Decides which links the cheap NLP score settles and which are worth an LLM call.",
    ),
    ("Fetch", "How fast and how politely pages are requested, and how the crawler backs off."),
    (
        "Priority",
        (
            "How the queue of pages still to visit is ordered: the NLP and LLM shares, and the "
            "weights of each priority strategy."
        ),
    ),
    ("Prompts", "The instructions the LLM receives when it judges a batch of links."),
    ("Providers", "Which LLM service answers, and which models it may use."),
    ("Pipelines", "How many workers each stage runs and how long its queue may grow."),
    (
        "Retries",
        (
            "What happens to a page whose fetch or scoring failed. Every retry sends another "
            "request or LLM call, so retries add load."
        ),
    ),
    ("Embeddings", "The model that turns text into vectors for similarity scoring."),
    ("NLP", "How link text and context are turned into a similarity score."),
    ("LLM", "Request limits for the language model calls."),
    ("URLs", "Which links count as the same page."),
    ("Export", "What a finished crawl writes to disk."),
    ("Observability", "Logging, debugging and the live graph connection."),
    ("Run", "Seeds and shutdown timing of a crawl."),
]

# Plain-language definitions the settings page shows on hover or focus.
# Keys are lower-case terms; the page matches them against labels and prose.
GLOSSARY = {
    "percentile": (
        "A link's place in its own page's scores: 90 % means it scores higher than 90 % of that "
        "page's links."
    ),
    "cascade": (
        "The two-stage filter: a cheap NLP score settles most links, and only the uncertain ones "
        "go to the LLM."
    ),
    "nlp score": (
        "A fast similarity score computed locally from the link's text and its context, with no "
        "LLM call."
    ),
    "llm score": (
        "A relevance judgement from the language model, which costs a request per batch of links."
    ),
    "backoff": (
        "The pause the crawler takes after a site answers with too many requests (429), growing "
        "with each one."
    ),
    "429": "The HTTP status 'too many requests': the site asks the crawler to slow down.",
    "jitter": (
        "A random extra pause added to each delay so that requests do not arrive on a fixed rhythm."
    ),
    "embedding": (
        "A list of numbers that stands for a text's meaning, so that similar texts get similar "
        "numbers."
    ),
    "cosine": (
        "A measure of how closely two embeddings point the same way; 1 is identical direction, 0 "
        "is unrelated."
    ),
    "top-k": "Keeping only the k best matches, here the k closest reference vectors to a link.",
    "dbscan": (
        "A clustering method that groups points lying close together and leaves isolated ones out."
    ),
    "queue": "The line of work waiting for a pipeline stage to pick it up.",
    "flush": (
        "Writing the buffered work out at once, instead of waiting for the next scheduled write."
    ),
    "backpressure": (
        "A full queue or buffer making the stage before it wait, so that memory does not grow "
        "without limit."
    ),
    "temperature": (
        "How much randomness the LLM uses when it picks its reply; 0 is the most repeatable."
    ),
    "demotion": "Lowering a page's priority so it is crawled later.",
    "worker": "One of the parallel loops that take items from a stage's queue and process them.",
    "priority": "A page's place in the queue; higher priority is crawled sooner.",
    "robots.txt": "A file where a site states which pages automated crawlers may fetch.",
    "seed": (
        "The number that starts a random sequence; the same seed gives the same random choices."
    ),
    "user-agent": "The name a crawler sends with each request so that a site knows who is asking.",
    "harvest": (
        "The share of the first k fetched pages that are relevant; harvest@k is that share over "
        "the first k fetches."
    ),
    "llm_all": (
        "Baseline that asks the LLM about every candidate link, instead of letting the NLP score "
        "choose which to ask."
    ),
    "no_llm": (
        "Baseline that replays the cascade's expansion without calling the LLM, so it shows what "
        "the NLP side does alone."
    ),
    "cascade replay": (
        "The cascade run again from its saved LLM answers; no live LLM calls are made."
    ),
    "novelty injection": (
        "A priority bonus for pages unlike those already seen. Example: after ten bread recipes, a"
        " page about bread ovens ranks higher."
    ),
    "coverage gap": (
        "A priority bonus for a topic region the crawl has barely visited. Example: 40 bread pages"
        " and no flour page, so flour pages get the boost."
    ),
    "semantic delta": (
        "How far a page's meaning moves from the page that linked to it. Example: a shop's contact"
        " page differs from its bread parent page."
    ),
    "random fraction": (
        "Of the high-confidence links sent to the LLM, the share picked at random rather than by "
        "NLP rank. Example: at 0.5, half are a random draw."
    ),
    "best-ranked": (
        "The rest of the LLM-bound high-confidence links, taken in NLP rank order. Example: with a"
        " 0.5 random fraction, the other half are the top-ranked links."
    ),
    "key cooldown": (
        "Minimum gap before the same API key is reused. Example: at 2 s, one key sends at most one"
        " request every 2 s and a second key takes the next."
    ),
    "backoff decay": (
        "How much each successful fetch shrinks the backoff pause (0.5 halves it). Example: a 4 s "
        "pause becomes 2 s after one success."
    ),
    "percentile bucketing": (
        "Splitting a page's links by their place in that page's own scores, instead of by fixed "
        "cut-offs, so every page has links in every band."
    ),
    "bucket": (
        "A group of links that the cascade treats the same way: dropped, kept to explore, sent to "
        "the LLM, or trusted on the NLP score."
    ),
    "middle band": (
        "The links between the two cut-offs. Every one of them goes to the LLM. Raise the low cut-"
        "off or lower the high one to shrink it."
    ),
    "high-confidence bucket": (
        "The links the NLP score rates above the high cut-off. Only a share of them goes to the "
        "LLM; the rest is trusted."
    ),
    "nlp bias": (
        "The share of a link's priority that comes from its NLP score. Only its ratio to the LLM "
        "bias matters."
    ),
    "llm bias": (
        "The share of a link's priority that comes from the LLM's judgement. Only its ratio to the"
        " NLP bias matters."
    ),
    "priority points": (
        "The units of a link's priority score, where higher is crawled sooner. A demotion "
        "subtracts points, so the page waits longer in the queue."
    ),
    "in flight": (
        "Requests that have been sent and not yet answered. The number of workers caps it."
    ),
    "politeness": (
        "How gently the crawler treats a site: the pause between requests, how many run at once, "
        "and how much a site's refusals slow it."
    ),
    "token": "The unit an LLM reads and bills: about four characters of English text.",
    "tokens": (
        "The units an LLM reads and bills: about four characters of English text each. The cost "
        "readouts estimate them from the prompt and link text."
    ),
    "template": (
        "A saved blueprint for one kind of crawl. It fixes the target, the seeds and the scoring "
        "focus the crawl starts with."
    ),
    "blueprint": (
        "A saved description of one crawl: its target, seeds, scoring focus and extraction schema."
    ),
    "debug trace": (
        "A log of each decision the crawler made for a page, which can include link text. It is "
        "written only while debugging is on."
    ),
    "queue bound": (
        "The most items a stage's queue may hold. When it is full, the stage before it waits."
    ),
    "requeue": "Putting a page back in the queue to be tried again later.",
}
