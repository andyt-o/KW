# Entry point that runs the Wayfinder MCP tool server over stdio via python -m.
from wayfinder_ai.mcp_toolkit.server import mcp

if __name__ == "__main__":
    mcp.run(transport="stdio")
