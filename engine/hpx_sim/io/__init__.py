"""IO: dependency-free JSON-Schema validation + artifact emission."""
from .contract import ContractError, emit, load_schema, validate

__all__ = ["ContractError", "emit", "load_schema", "validate"]
