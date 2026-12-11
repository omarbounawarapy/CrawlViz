"""The `storage` settings: the section models and the defaults this domain owns.

`crawlviz.config` composes them into `RuntimeConfig` (ADR 7).
"""

from crawlviz.shared import ConfigSection, settings_field

EXPORT_BATCH_SIZE: int = 1


class ExportConfig(ConfigSection):
    """Item export / persistence batching (pipelines/export_sink.py)."""

    batch_size: int = settings_field(
        EXPORT_BATCH_SIZE,
        "Number of transformed items grouped into one export batch.",
        "Export",
        unit="items",
        gt=0,
        effect="Larger batches mean fewer writes; smaller batches write more often.",
    )
