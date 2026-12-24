"""Replies of the ``/benchmark`` routes: recorded runs, curves, frozen graphs and the audit.

A figure is null when there is nothing to measure it on. The parts of a record that keep
the shape of their own file (manifest, settings, a page's links) stay plain JSON."""

from pydantic import BaseModel, ConfigDict

from .config import JsonObject


class _Reply(BaseModel):
    model_config = ConfigDict(extra="forbid")


class BenchmarkRunSummary(_Reply):
    """One recorded run. ``found`` counts relevant pages, ``found_label2`` the target ones."""

    name: str
    graph: str
    policy: str
    rep: int
    budget: int
    valid: bool
    status: str
    replay: bool
    fetched: int
    found: int
    found_label2: int
    harvest30: float | None
    input_tokens: int
    output_tokens: int
    llm_calls: int
    llm_replayed: int
    wall_seconds: float
    replay_misses: int
    problems: list[str]
    short: bool


class BenchmarkRunReply(BenchmarkRunSummary):
    """A run with the pages it fetched, in order, and the label of each."""

    sequence: list[str]
    labels: list[int]
    manifest: JsonObject
    settings: JsonObject


class CurvePoint(_Reply):
    k: int
    mean: float | None
    ci95: float | None


class ArmCurve(_Reply):
    """The mean curve of one arm over its runs, and what its answers cost."""

    runs: int
    points: list[CurvePoint]
    short: int
    tokens: float
    rel_per_call: float | None
    rel_per_1k_tokens: float | None


class ValidityCounts(_Reply):
    """``early`` runs stopped before their budget; they are valid and counted there too."""

    valid: int
    invalid: int
    early: int


class CurvesReply(_Reply):
    min_grade: int
    series: dict[str, ArmCurve]
    validity: dict[str, ValidityCounts]


class Hypothesis(_Reply):
    id: str
    text: str
    comparison: str


class ProtocolArm(_Reply):
    arm: str
    repeats: str
    scopes: str
    llm: str


class ProtocolModel(_Reply):
    role: str
    provider: str
    model: str


class Amendment(_Reply):
    title: str
    body: str


class ProtocolSummary(_Reply):
    """What the experiment protocol states; empty when there is no protocol file."""

    hypotheses: list[Hypothesis]
    arms: list[ProtocolArm]
    budgets: list[int]
    models: list[ProtocolModel]
    primary_metric: str
    amendments: list[Amendment]


class OutDegree(_Reply):
    mean: float
    median: float
    max: int


class DepthRow(_Reply):
    depth: int
    pages: int
    label1: int
    label2: int


class GraphOverview(_Reply):
    pages: int
    edges: int
    absent_links: int
    reachable: int
    out_degree: OutDegree
    labels: dict[int, int]
    relevant_unreachable: int
    depth: list[DepthRow]


class AnnotatorAgreement(_Reply):
    """The second annotator against the first, on the pages both labelled."""

    n: int
    agreement: float | None
    kappa: float | None
    agreement_binary: float | None
    kappa_binary: float | None


class AuditScoreReply(AnnotatorAgreement):
    """The judge against a human. Confusion rows are the judge, columns the human."""

    sampled: int
    confusion: list[list[int]]
    confusion_binary: list[list[int]]
    kappa_ci: list[float | None]
    relevant_precision: float | None
    relevant_recall: float | None
    reweighted: float | None
    human_vs_annotator1: AnnotatorAgreement | None


class BenchmarkOverviewReply(_Reply):
    protocol: ProtocolSummary
    graphs: dict[str, GraphOverview]
    audit: AuditScoreReply | None
    runs: int


class GraphNode(_Reply):
    """A page of a frozen graph; ``parent`` is the page it is first reached from."""

    id: str
    parent: str | None
    title: str
    label: int
    depth: int
    out: int


class BenchmarkGraphReply(_Reply):
    """The part of a frozen graph around its seed page. ``cross_links`` are not drawn."""

    name: str
    seed: str
    topic: str
    total: int
    shown: int
    cross_links: int
    nodes: list[GraphNode]


class BenchmarkPageReply(_Reply):
    id: str
    title: str | None
    label: int
    text: str
    links: list[JsonObject]


class ArmTokens(_Reply):
    tokens_per_page: float
    runs: int
    tokens_for_budget: float


class TokenEstimateReply(_Reply):
    """Tokens a budget would cost, for the arms that have recorded runs."""

    budget: int
    arms: dict[str, ArmTokens]


class AuditItem(_Reply):
    """A page to label. It never carries the judge's label, so the audit stays blind."""

    id: str
    title: str
    excerpt: str
    human_label: int | None


class AuditReply(_Reply):
    annotator: str
    items: list[AuditItem]
    done: int


class AuditLabelReply(_Reply):
    id: str
    human_label: int | None
    done: int


class BenchmarkJobReply(BaseModel):
    """The current or last job; only ``state`` and ``log`` when none has run.

    The last job is read from a file an older version may have written, so keys this
    version does not know are left out instead of refused."""

    model_config = ConfigDict(extra="ignore")

    state: str
    log: list[str]
    kind: str | None = None
    command: str | None = None
    returncode: int | None = None
    elapsed: float | None = None
    expected_results: int | None = None
    new_results: list[str] | None = None
    rate_limit_mentions: int | None = None
