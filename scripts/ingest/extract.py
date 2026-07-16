#!/usr/bin/env python3
"""
Fidelity ingestion — stage 1: extract question images from a College Board SAT
question-set PDF and pair each with its official CB question ID.

The corpus PDFs render one question per image (DCTDecode / raw JPEG XObjects).
Each page also carries a text-layer table mapping "question #" -> 8-hex CB id, in
top-to-bottom order. We extract images in content-stream draw order (which equals
visual top-to-bottom order) and pair position-for-position with the id table.

No PIL needed: DCTDecode stream bytes ARE a JPEG file, written verbatim.

Usage:
  python3 extract.py "<abs path to a subsection folder>" <subsection_id> <out_dir>
Extracts every "<Name> N.pdf" in the folder into <out_dir>/<subsection_id>/,
writing <cb_id>.jpg per question plus a manifest.json.
"""
import sys, os, re, json, glob
import pypdf
from pypdf.generic import ContentStream

HEX8 = re.compile(r"[0-9a-f]{8}(?=\s+\d)")  # cb id = 8 lowercase hex, followed by the difficulty number


def mul(a, b):
    return [
        a[0]*b[0]+a[1]*b[2], a[0]*b[1]+a[1]*b[3],
        a[2]*b[0]+a[3]*b[2], a[2]*b[1]+a[3]*b[3],
        a[4]*b[0]+a[5]*b[2]+b[4], a[4]*b[1]+a[5]*b[3]+b[5],
    ]


def page_image_order(page, reader):
    """Return XObject image names in visual top-to-bottom order via the content stream."""
    cs = ContentStream(page.get_contents(), reader)
    ctm = [1, 0, 0, 1, 0, 0]
    stack = []
    order = []
    xobjs = page.get("/Resources", {}).get("/XObject", {})
    for operands, op in cs.operations:
        if op == b"q":
            stack.append(ctm[:])
        elif op == b"Q":
            ctm = stack.pop() if stack else ctm
        elif op == b"cm":
            m = [float(x) for x in operands]
            ctm = mul(m, ctm)
        elif op == b"Do":
            name = str(operands[0])
            obj = xobjs.get(name)
            if obj is not None and obj.get_object().get("/Subtype") == "/Image":
                order.append((name, ctm[5]))  # ctm[5] = translated y (higher = upper)
    order.sort(key=lambda t: -t[1])
    return [n for n, _ in order]


def page_ids(page):
    text = page.extract_text() or ""
    return HEX8.findall(text)


def extract_pdf(pdf_path, out_dir, source_label):
    reader = pypdf.PdfReader(pdf_path)
    manifest = []
    for pi, page in enumerate(reader.pages):
        names = page_image_order(page, reader)
        ids = page_ids(page)
        xobjs = page.get("/Resources", {}).get("/XObject", {})
        if len(names) != len(ids):
            print(f"  ! {os.path.basename(pdf_path)} p{pi}: {len(names)} images vs {len(ids)} ids — SKIP page")
            continue
        for name, cb_id in zip(names, ids):
            obj = xobjs[name].get_object()
            flt = obj.get("/Filter")
            flt = flt[0] if isinstance(flt, list) else flt
            data = obj.get_data()
            if str(flt) != "/DCTDecode":
                print(f"  ! {cb_id}: filter {flt} not DCTDecode — skipped")
                continue
            fn = f"{cb_id}.jpg"
            with open(os.path.join(out_dir, fn), "wb") as f:
                f.write(data)
            manifest.append({
                "cb_id": cb_id,
                "source_pdf": source_label,
                "page": pi,
                "width": int(obj.get("/Width")),
                "height": int(obj.get("/Height")),
                "image": fn,
            })
    return manifest


def main():
    folder, subsection_id, out_root = sys.argv[1], sys.argv[2], sys.argv[3]
    out_dir = os.path.join(out_root, subsection_id)
    os.makedirs(out_dir, exist_ok=True)
    pdfs = sorted(glob.glob(os.path.join(folder, "*.pdf")))
    manifest = []
    for pdf in pdfs:
        label = os.path.splitext(os.path.basename(pdf))[0]
        print(f"Extracting {label} ...")
        manifest.extend(extract_pdf(pdf, out_dir, label))
    # de-dupe by cb_id (some corpora repeat items across sets)
    seen = {}
    for m in manifest:
        seen[m["cb_id"]] = m
    manifest = list(seen.values())
    with open(os.path.join(out_dir, "manifest.json"), "w") as f:
        json.dump({"subsection": subsection_id, "count": len(manifest), "items": manifest}, f, indent=2)
    print(f"\n{subsection_id}: {len(manifest)} unique items -> {out_dir}")


if __name__ == "__main__":
    main()
