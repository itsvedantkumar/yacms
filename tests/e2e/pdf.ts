import { inflateSync } from 'node:zlib';

export type Sheet = {
  /** In millimetres. */
  width: number;
  height: number;
  /** In the order of printing, without a mark where a new line or cell begins. */
  text: string;
  /** Every text size on it, in CSS pixels. */
  textSizes: number[];
};

/** What Chromium's `page.pdf()` printed, sheet by sheet. Reads no other PDF. */
export function sheetsOf(pdf: Buffer): Sheet[] {
  const objects = new Map<string, { head: string; body: string }>();
  for (const [, id, content] of pdf
    .toString('latin1')
    .matchAll(/(\d+) 0 obj\n(.*?)\nendobj/gs)) {
    const [head, ...stream] = content!.split(' stream\n');
    objects.set(id!, { head: head!, body: bodyOf(head!, stream.join(' stream\n')) });
  }
  const pages = [...objects.values()].filter(({ head }) => /\/Type \/Page\b/.test(head));
  return pages.map(({ head }) => {
    const [, width, height] = /\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/.exec(head)!;
    const letters = new Map(
      [...head.matchAll(/\/(F\d+) (\d+) 0 R/g)].map(([, font, id]) => {
        const [, map] = /\/ToUnicode (\d+)/.exec(objects.get(id!)!.head)!;
        return [font!, lettersOf(objects.get(map!)!.body)];
      })
    );
    const content = objects.get(/\/Contents (\d+)/.exec(head)![1]!)!.body;
    let font = '';
    let text = '';
    const textSizes = new Set<number>();
    for (const [, name, size, codes] of content.matchAll(
      /\/(F\d+) ([\d.]+) Tf|<([0-9A-F]+)> Tj/g
    )) {
      if (name) {
        font = name;
        textSizes.add(Number(size));
      } else {
        const known = letters.get(font)!;
        for (let at = 0; at < codes!.length; at += known.digits) {
          text += known.map.get(codes!.slice(at, at + known.digits));
        }
      }
    }
    return {
      width: toMm(width!),
      height: toMm(height!),
      text,
      textSizes: [...textSizes],
    };
  });
}

const toMm = (points: string) => (Number(points) / 72) * 25.4;

/** The unpacked stream of an object. Those without one have no length either. */
function bodyOf(head: string, stream: string): string {
  const [, length = '0'] = /\/Length (\d+)/.exec(head) ?? [];
  const body = stream.slice(0, Number(length));
  return head.includes('/FlateDecode')
    ? inflateSync(Buffer.from(body, 'latin1')).toString('latin1')
    : body;
}

/** Which letters the codes of a font stand for. */
function lettersOf(table: string) {
  const map = new Map<string, string>();
  const digits = /begincodespacerange\n<(\w+)>/.exec(table)![1]!.length;
  const toText = (hex: string) => Buffer.from(hex, 'hex').swap16().toString('utf16le');
  for (const [, block] of table.matchAll(/beginbfchar\n(.*?)endbfchar/gs)) {
    for (const [, code, hex] of block!.matchAll(/<(\w+)> <(\w+)>/g)) {
      map.set(code!, toText(hex!));
    }
  }
  for (const [, block] of table.matchAll(/beginbfrange\n(.*?)endbfrange/gs)) {
    for (const [, from, to, hex] of block!.matchAll(/<(\w+)> <(\w+)> <(\w+)>/g)) {
      const first = parseInt(from!, 16);
      for (let code = first; code <= parseInt(to!, 16); code++) {
        const letter = parseInt(hex!, 16) + code - first;
        map.set(
          code.toString(16).toUpperCase().padStart(digits, '0'),
          String.fromCharCode(letter)
        );
      }
    }
  }
  return { map, digits };
}
