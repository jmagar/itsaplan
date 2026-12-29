import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { visibleText } from './visibleText';

describe('visibleText', () => {
  it('writes out what draws nothing or turns the text around', () => {
    assert.equal(
      visibleText('a\u202Eb\u200Bc\u2069\u001B[2K\rd'),
      'a‹U+202E›b‹U+200B›c‹U+2069›‹U+001B›[2K‹U+000D›d',
    );
  });

  it('leaves the layout of a text, its joiners and its emoji', () => {
    const text = 'if a:\n\tb\nمی\u200Cخواهد 👩\u200D💻';
    assert.equal(visibleText(text.replaceAll('\n', '\r\n')), text);
  });
});
