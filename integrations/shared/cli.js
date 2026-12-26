import { parseArgs } from 'node:util';
import { readFile } from 'node:fs/promises';
import { stdin, stdout } from 'node:process';

export async function runCli(answerItem) {
  try {
    const { values, positionals } = parseArgs({
      options: { model: { type: 'string' }, provider: { type: 'string' },
        url: { type: 'string' }, timeout: { type: 'string' }, help: { type: 'boolean' } },
      allowPositionals: true,
    });
    if (values.help || positionals.length > 1) {
      console.log('node cli.js [item.json] [--model NAME] [--provider NAME] [--url LOCAL_URL] [--timeout MS]\nReads one JSON item from stdin when no file is supplied.');
      if (!values.help) process.exitCode = 1;
    } else {
      let source = '';
      if (positionals.length) source = await readFile(positionals[0], 'utf8');
      else for await (const chunk of stdin.setEncoding('utf8')) source += chunk;
      const result = await answerItem(JSON.parse(source), {
        model: values.model, provider: values.provider, baseURL: values.url,
        timeoutMs: values.timeout === undefined ? undefined : Number(values.timeout),
      });
      stdout.write(JSON.stringify(result) + '\n');
      if (result.status !== 'completed') process.exitCode = 2;
    }
  } catch (error) {
    console.error(JSON.stringify({ status: 'error', error: error.message }));
    process.exitCode = 1;
  }
}
