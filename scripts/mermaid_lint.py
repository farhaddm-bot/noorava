#!/usr/bin/env python3
"""Stage 0 (revised): lint mermaid blocks in docs/*.md for structural errors.
Read-only. Exits non-zero if a structural problem is found."""
import re, glob, sys

problems = []
for f in sorted(glob.glob('/home/z/my-project/docs/*.md')):
    text = open(f, encoding='utf-8').read()
    for idx, block in enumerate(re.findall(r'```mermaid\n(.*?)```', text, re.S), 1):
        lines = [l.strip() for l in block.strip().splitlines() if l.strip()]
        header = lines[0]
        if header.startswith('erDiagram'):
            for l in lines[1:]:
                if l in ('{', '}'):
                    continue
                if re.match(r'^[A-Z_]+\s*\{$', l) or l == '}':
                    continue
                if re.match(r'^(string|int|bool|datetime)\s+\w+(\s+(PK|FK|UK))?$', l):
                    continue
                if re.match(r'^[A-Z_]+\s+\}?[|o]+\-\-[|o]+\{?\s+[A-Z_]+\s*:', l):
                    continue
                problems.append(f'{f} erDiagram#{idx}: unparseable line -> {l[:80]}')
        elif header.startswith('flowchart'):
            subs = sum(1 for l in lines if l.startswith('subgraph '))
            ends = sum(1 for l in lines if l == 'end')
            if subs != ends:
                problems.append(f'{f} flowchart#{idx}: subgraph/end mismatch {subs}/{ends}')
        else:
            problems.append(f'{f} block#{idx}: unknown diagram type -> {header[:40]}')

# tracking-code check: XXXX only allowed inside NEC-YYMMDD-XXXX
for f in sorted(glob.glob('/home/z/my-project/docs/*.md')):
    for i, line in enumerate(open(f, encoding='utf-8'), 1):
        if 'XXXX' in line and 'NEC-YYMMDD-XXXX' not in line:
            problems.append(f'{f}:{i}: bare XXXX -> {line.strip()[:80]}')

if problems:
    print('MERMAID/PLACEHOLDER ISSUES:')
    for p in problems:
        print(' -', p)
    sys.exit(1)
print('ALL MERMAID BLOCKS + PLACEHOLDER SCAN OK')
