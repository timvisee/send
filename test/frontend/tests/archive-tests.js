import assert from 'assert';
import Archive from '../../../app/archive';

function file(name, size = 1) {
  const blob = new Blob(['x'.repeat(size)], { type: 'text/plain' });
  blob.name = name;
  return blob;
}

function archive(prefix, template, names = ['a.txt', 'b.txt']) {
  const a = new Archive(
    names.map(n => file(n)),
    86400,
    1,
    prefix,
    template
  );
  a.createdAt = new Date(2026, 3, 22, 14, 32, 5);
  return a;
}

describe('Archive', function() {
  describe('name', function() {
    it('uses the file name for a single file', function() {
      assert.equal(new Archive([file('a.txt')]).name, 'a.txt');
    });

    it('defaults to Send-Archive.zip for multiple files', function() {
      assert.equal(
        new Archive([file('a'), file('b')]).name,
        'Send-Archive.zip'
      );
    });

    it('renders date and time placeholders', function() {
      const cases = {
        '{prefix}_{yyyy}{mm}{dd}_{hh}{mi}{ss}': 'Send-Archive_20260422_143205',
        '{prefix}_{yy}_{mm}_{dd}': 'Send-Archive_26_04_22',
        '{date}': '2026-04-22',
        '{datetime}': '2026-04-22-1432'
      };
      for (const [template, expected] of Object.entries(cases)) {
        assert.equal(archive('Send-Archive', template).name, `${expected}.zip`);
      }
    });

    it('keeps unknown and inherited placeholders literal', function() {
      assert.equal(
        archive('Send-Archive', '{prefix}_{nope}_{constructor}').name,
        'Send-Archive_{nope}_{constructor}.zip'
      );
    });

    it('keeps non-ASCII characters in {filename}', function() {
      assert.equal(
        archive('x', '{filename}', ['отчёт 2026.pdf', 'b.txt']).name,
        'отчёт 2026.zip'
      );
    });

    it('replaces characters that are unsafe in file names', function() {
      assert.equal(
        archive('a/b\\c', '{prefix} {hh}:{mi}').name,
        'a_b_c 14_32.zip'
      );
    });

    it('falls back to Send-Archive when the name is empty', function() {
      assert.equal(archive('', '{prefix}').name, 'Send-Archive.zip');
      assert.equal(archive('', '').name, 'Send-Archive.zip');
    });

    it('does not append a second .zip extension', function() {
      assert.equal(
        archive('Send-Archive', '{prefix}.ZIP').name,
        'Send-Archive.ZIP'
      );
    });
  });

  describe('addFiles', function() {
    it('sets the timestamp when the first files are added', function() {
      const a = new Archive();
      const old = new Date(2000, 0, 1);
      a.createdAt = old;
      a.addFiles([file('a.txt')], Infinity, 10);
      assert.ok(a.createdAt > old);

      const first = new Date(2001, 0, 1);
      a.createdAt = first;
      a.addFiles([file('b.txt')], Infinity, 10);
      assert.equal(a.createdAt, first);
    });
  });
});
