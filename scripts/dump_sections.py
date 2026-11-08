#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""استخراج بخش‌های کلیدی HTML برای طراحی نسخه 1.2.0"""
import re, sys

SRC = '/home/z/my-project/download/noor-ehsan-fatemi-site-v1.1.0/index.html'
html = open(SRC, encoding='utf-8').read()

def dump(name, start, end):
    print(f'\n########## {name} [{start}:{end}] ##########')
    chunk = html[start:end]
    chunk = re.sub(r'><', '>\n<', chunk)
    print(chunk)

# 1) header block (logo + nav + mobile menu button)
dump('HEADER', 3132, 10830)

# 2) CTA donation section (ثباتِ شما، آیندهٔ آن‌ها)
dump('CTA-DONATE', 161705, 172321)
