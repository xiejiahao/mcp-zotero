#!/usr/bin/env python3
"""Create a minimal Word doc with <zcite> placeholders for inject_citations test."""
from docx import Document
from pathlib import Path

doc = Document()
doc.add_heading("Group-library inject_citations test", level=1)

p1 = doc.add_paragraph(
    "Topological semimetals were first analyzed in the pyrochlore iridates "
)
# zcite must be in its own dedicated TextRun per inject_citations docstring
p1.add_run('<zcite keys="5Z25K6RR"/>')
p1.add_run(" and have since been observed in numerous compounds.")

# Second paragraph with the same key for "subsequent" citation (apa renders shorter)
p2 = doc.add_paragraph("Later work expanded the classification ")
p2.add_run('<zcite keys="5Z25K6RR"/>')
p2.add_run(".")

out = Path("/tmp/zotero-mcp-fork-test.docx")
doc.save(str(out))
print(f"Wrote {out}, {out.stat().st_size} bytes")
