# Entry point that runs the WayTogether MCP tool server over stdio via python -m.
from waytogether_ai.mcp_toolkit.server import mcp

if __name__ == "__main__":
    mcp.run(transport="stdio")
