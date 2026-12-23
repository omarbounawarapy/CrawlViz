import re
from typing import TypeGuard

import numpy as np
from scipy.spatial.distance import cosine

from .vector_space import VectorSpace


def cosine_distances(vector: np.ndarray, matrix: np.ndarray) -> np.ndarray:
    """Cosine distance from ``vector`` to each row of ``matrix``.

    The same arithmetic as ``scipy.spatial.distance.cosine`` row by row, to the last bit
    (a zero vector gives NaN here too), so scores do not depend on which one ran. ``vecdot``
    is what keeps it so: ``matrix @ vector`` adds in another order and rounds differently.
    """
    norms_squared = np.vecdot(vector, vector) * np.vecdot(matrix, matrix)
    with np.errstate(divide="ignore", invalid="ignore"):
        distances: np.ndarray = 1.0 - np.vecdot(matrix, vector) / np.sqrt(norms_squared)
    return distances.clip(0.0, 2.0)


def has_direction(vector: np.ndarray | None) -> TypeGuard[np.ndarray]:
    """Whether a vector can be compared at all: an all-zero one says nothing, like a missing one."""
    return vector is not None and bool(np.any(vector))


def space_distances(
    link_vec: np.ndarray | None, space_matrix: np.ndarray | None
) -> np.ndarray | None:
    """Cosine distances to the rows of the space that can be compared, None if there are none."""
    if space_matrix is None or not has_direction(link_vec):
        return None
    distances = cosine_distances(link_vec, space_matrix)
    comparable = distances[~np.isnan(distances)]  # an all-zero row gives NaN
    return comparable if len(comparable) else None


class FeatureExtractor:
    """Computes all document-level features for a (link, parent, target) triple.

    Does NOT call the LLM. Pure math + embeddings. All inputs must
    already be embedded.
    """

    def __init__(self, target_top_k: int = 2):
        self.target_top_k = target_top_k

    # =========================================================
    # LINK vs PARENT ANALYSIS
    # =========================================================

    def lexical_overlap(self, anchor: str, parent_content: str) -> float:
        """Token-level Jaccard overlap between anchor text and parent content.

        Returns:
            A value from 0.0 to 1.0.
        """
        if not anchor or not parent_content:
            return 0.0

        anchor_tokens = set(re.findall(r"\w+", anchor.lower()))
        parent_tokens = set(re.findall(r"\w+", parent_content.lower()))

        if not anchor_tokens or not parent_tokens:
            return 0.0

        intersection = anchor_tokens & parent_tokens
        union = anchor_tokens | parent_tokens
        return float(len(intersection) / len(union))

    @staticmethod
    def vocab_coverage(anchor: str, vocab: set[str]) -> float:
        """Fraction of the anchor's tokens found in the target vocabulary.

        Replaces page-vs-anchor Jaccard (~0 for any real page) with a signal
        about the anchor itself: does it use words the target topic uses?
        """
        tokens = set(re.findall(r"\w+", (anchor or "").lower()))
        if not tokens or not vocab:
            return 0.0
        return float(len(tokens & vocab) / len(tokens))

    @staticmethod
    def adaptive_radius(space_matrix: np.ndarray, percentile: float = 15.0) -> float:
        """Density radius taken from the space's own geometry: the given
        percentile of pairwise cosine distances. A fixed radius (0.3) is
        never reached by sentence-embedding neighbours, so density was 0.
        """
        n = 0 if space_matrix is None else space_matrix.shape[0]
        if n < 3:
            return 0.3
        norm = space_matrix / (np.linalg.norm(space_matrix, axis=1, keepdims=True) + 1e-9)
        dist = 1.0 - norm @ norm.T
        return float(np.percentile(dist[np.triu_indices(n, k=1)], percentile))

    @staticmethod
    def boilerplate_score(vec: np.ndarray, proto_matrix: np.ndarray | None) -> float:
        """Max cosine similarity to navigation/legal prototype phrases
        (contact, privacy, copyright, ...). High = probably not content."""
        if vec is None or proto_matrix is None or proto_matrix.shape[0] == 0:
            return 0.0
        norm_p = proto_matrix / (np.linalg.norm(proto_matrix, axis=1, keepdims=True) + 1e-9)
        sims = norm_p @ (vec / (np.linalg.norm(vec) + 1e-9))
        return float(max(0.0, sims.max()))

    def semantic_delta(
        self,
        link_vec: np.ndarray,
        parent_vec: np.ndarray,
    ) -> float:
        """How much does the link semantically diverge from its parent?

        High delta = exploration candidate.

        Returns:
            Cosine distance: 0 = same, 1 = orthogonal, 2 = opposite.
        """
        if not has_direction(link_vec) or not has_direction(parent_vec):
            return 0.0
        return float(cosine(link_vec, parent_vec))

    def contextual_consistency(
        self,
        context_vec: np.ndarray,
        parent_vec: np.ndarray,
    ) -> float:
        """How consistent is the link's surrounding context with the parent node?

        Returns:
            Cosine similarity: 1 = identical context, 0 = unrelated.
        """
        if not has_direction(context_vec) or not has_direction(parent_vec):
            return 0.0
        sim = 1.0 - cosine(context_vec, parent_vec)
        return float(max(0.0, sim))

    # =========================================================
    # LINK vs TARGET ANALYSIS
    # =========================================================

    def distance_to_nearest_cluster(
        self,
        link_vec: np.ndarray,
        cluster_centroids: dict[int, np.ndarray],
    ) -> float:
        centroids = [c for c in cluster_centroids.values() if has_direction(c)]
        if not centroids or not has_direction(link_vec):
            return 1.0
        return float(min(cosine(link_vec, centroid) for centroid in centroids))

    def target_similarity(
        self, link_vec: np.ndarray, target_space: VectorSpace, top_k: int | None = None
    ) -> float:
        """Mean similarity to the top-k nearest vectors in the target's
        semantic basis (report eq. 1 -- a basis rather than a single
        vector, since a topic is rarely well represented by one point).
        """
        if link_vec is None or len(target_space) == 0:
            return 0.0

        top_k = top_k if top_k is not None else self.target_top_k
        neighbors = target_space.similarity_search(query=link_vec, top_k=top_k)
        if not neighbors:
            return 0.0

        return float(np.mean([sim for _, sim in neighbors]))

    # =========================================================
    # GLOBAL SPACE ANALYSIS
    # =========================================================

    def region_density(
        self,
        link_vec: np.ndarray,
        space_matrix: np.ndarray,
        radius: float = 0.3,
    ) -> float:
        """What fraction of the space is within cosine distance `radius` of `link_vec`?

        Returns:
            0 for an isolated region, 1 for a saturated region.
        """
        return self._density(space_distances(link_vec, space_matrix), radius)

    @staticmethod
    def _density(distances: np.ndarray | None, radius: float) -> float:
        if distances is None:
            return 0.0
        return float(np.sum(distances <= radius) / distances.shape[0])

    def novelty_injection_score(
        self,
        link_vec: np.ndarray,
        space_matrix: np.ndarray,
        top_k: int = 5,
    ) -> float:
        """How novel is this vector relative to the current space?

        Returns:
            1.0 for fully novel, 0.0 for fully redundant.
        """
        return self._novelty(space_distances(link_vec, space_matrix), top_k)

    @staticmethod
    def _novelty(distances: np.ndarray | None, top_k: int = 5) -> float:
        if distances is None:
            return 1.0
        top_k_sims = np.sort(1.0 - distances)[-top_k:]
        avg_top = float(np.mean(top_k_sims))
        return float(1.0 - avg_top)

    def coverage_gap_score(
        self,
        target_similarity: float,
        link_vec: np.ndarray,
        space_matrix: np.ndarray,
    ) -> float:
        """Estimate whether the link fills a gap between the current space and the target.

        A high score means the link sits in a region the space hasn't
        covered yet on the way toward the target.
        """
        if link_vec is None:
            return 0.0

        density = self.region_density(link_vec, space_matrix)

        # High target sim + low density = valuable coverage gap fill
        return float(target_similarity * (1.0 - density))

    # =========================================================
    # FULL FEATURE VECTOR
    # =========================================================

    def extract_all(
        self,
        link_vec: np.ndarray,
        anchor: str,
        context_vec: np.ndarray,
        parent_vec: np.ndarray,
        parent_content: str,
        space_matrix: np.ndarray,
        vector_space: VectorSpace,
        cluster_centroids: dict[int, np.ndarray] | None = None,
        anchor_vec: np.ndarray | None = None,
        parent_relevance: float = 0.0,
        boilerplate_matrix: np.ndarray | None = None,
        vocab: set[str] | None = None,
        density_radius: float = 0.3,
    ) -> dict[str, float]:
        """Compute the full feature vector for one link.

        Returns:
            A flat dict of every computed signal.
        """
        target_sim = self.target_similarity(link_vec, vector_space)
        # Density and novelty read the same distances, the costliest part of a link's features.
        distances = space_distances(link_vec, space_matrix)
        density = self._density(distances, density_radius)
        novelty = self._novelty(distances)
        anchor_probe = anchor_vec if anchor_vec is not None else link_vec

        return {
            # Link vs Parent
            "lexical_overlap": (
                self.vocab_coverage(anchor, vocab)
                if vocab
                else self.lexical_overlap(anchor, parent_content)
            ),
            "parent_relevance": parent_relevance,
            "semantic_delta": self.semantic_delta(link_vec, parent_vec),
            "contextual_consistency": self.contextual_consistency(context_vec, parent_vec),
            # Link vs Target
            "target_similarity": target_sim,
            "cluster_distance": self.distance_to_nearest_cluster(link_vec, cluster_centroids or {}),
            # Global Space
            "region_density": density,
            "anchor_similarity": self.target_similarity(anchor_probe, vector_space),
            "boilerplate_score": self.boilerplate_score(anchor_probe, boilerplate_matrix),
            "novelty_injection": novelty,
            "coverage_gap": float(target_sim * (1.0 - density)),
        }
