# Hardware Bench

[Compare two benchmarks in your browser](https://coolcode.ca/hardwarebench/) · By Jeffrey Dyer

<!-- coolcode:guide -->
Try the fictional render. Machine B completes a frame in 8 seconds at 150 W and machine A takes 12 seconds at 80 W. B delivers 50% more frames per hour but 20% fewer per watt-hour. Move B to 120 W to tie on energy. Choose Thread mismatch to see why the comparison stops. With your own files, check that both jobs did the same work and supply measured wall power only if available.
<!-- /coolcode:guide -->

Use **Run a batch** to project how long 1 to 1,000,000 sequential jobs would take at each measured mean. The estimate multiplies seconds per job by the number of jobs, assumes no gaps, and only shows watt-hours when energy per job is available. The batch size stays in this tab and the JSON export still describes the underlying benchmark.

[Render example](https://coolcode.ca/hardwarebench/#example=render) · [Encode example](https://coolcode.ca/hardwarebench/#example=encode) · [Mismatched thread counts](https://coolcode.ca/hardwarebench/#example=threads)

## Bring two exports

On each computer run the same successful job with [Hyperfine](https://github.com/sharkdp/hyperfine). For example, with an existing test archive, Python 3 and a POSIX shell, run this read-only archive check in a directory without a previous timing.json file.

```sh
hyperfine --warmup 1 --runs 5 --export-json timing.json 'python3 -m zipfile -t fixture.zip'
```

Use the same archive and software builds. Check that the archive passes and outputs agree. Choose a job long enough for your meter to resolve. Keep a separate JSON file from each system. Choose Compare my files, select both exports and choose one result on each side. Check the actual workload and settings yourself. For a throughput-only comparison leave both power readings blank.

- Hyperfine v1 uses [command, parameters, times and exit_codes](https://github.com/sharkdp/hyperfine/blob/v1.19.0/src/benchmark/benchmark_result.rs). A custom command name may hide the real invocation. Avoid aliases. Version 1 exports lack the precise version.
- Hyperfine v2 uses [command, parameters, measurements and version](https://github.com/sharkdp/hyperfine/blob/v2.0.0/tests/snapshots/integration_tests__json_export_basic.snap). Wall-clock seconds are required. CPU time and summary statistics are ignored.
- [Timing CSV](web/template.csv) is a custom UTF-8 format. Use the exact header workload,settings,seconds and one line per successful run. Quote comma-containing fields. Inside quoted fields double any literal quotation marks. Identical workload and settings columns group repeated runs. Use stable labels that include input, test version, resolution and thread count where applicable. Only decimal seconds are accepted.

Invalid rows and failed runs reject the whole file. Files are limited to 2 MiB, 500 results and 20,000 runs each. A difference in format, known Hyperfine version, case-sensitive command, parameter values, explicit environment overrides or CSV labels blocks all ratios. Check that hardware settings, warm-ups, cache state and machine load are comparable. The tool cannot verify labels, identical outputs or environmental conditions.

## Calculation and scope

One invocation is one job. The arithmetic mean of all raw elapsed times gives seconds per job. Divide 3,600 by this mean for jobs per hour with no idle gaps. The bars start at zero and each pair scales to its larger reading. Visible ranges are observed minima and maxima. No outliers are removed. Differences are descriptive and do not establish statistical significance.

For energy comparisons use the time-weighted average whole-system wall watts over the same active runs and confirm both readings. Exclude gaps and warm-ups. Hardware power ratings, thermal design power, CPU telemetry and idle power cannot substitute for wall measurements. Multiply seconds per job by watts for joules per job. Divide 3,600 by joules per job to get jobs per watt-hour, equivalent to jobs per hour per watt. Relative differences use the unrounded B-to-A ratios. Equal energy occurs at A’s joules per job divided by B’s seconds. The slider assumes an unchanged B runtime, which real power controls may affect.

All examples are fictional. No vendor tests, hardware rankings, API keys, downloaded datasets or scheduled updates are involved. The app reads files in the browser, never runs commands, and keeps no browser storage. The CoolCode counter gets no filenames, readings, commands or timings. Only preset IDs appear in links. Clear files or switch to an example to discard selections. Explicit environment override values are compared in memory and excluded from the saved report. The optional downloaded report includes raw timings, job labels and settings that may contain private paths or commands. Review before sharing. It is a summary export, not a Hyperfine input.

## Expand or customize

Visitors can load any two matching exports. For a new built-in example append an object in [web/config.mjs](web/config.mjs) with a unique lowercase URL-safe id, label, job and two records a and b. Give each record settings, a nonempty times array in seconds and positive watts. Keep differing settings if illustrating a blocked pair. The controls and #example= links are generated from this array. The same file defines size and row limits. Update the instructions and tests when changing limits. The source links appear in [web/index.html](web/index.html). No data refresh step is needed.

Run the following from the repository root. The static build uses only the Python standard library and writes dist/. Browser testing uses Playwright and Chromium.

```sh
node --test tests/*.test.mjs
python3 -m unittest discover -s tests -v
python3 scripts/build.py
python3 -m pip install -r tests/browser-requirements.txt
python3 -m playwright install chromium
python3 tests/browser_smoke.py
python3 -m http.server --directory dist 8000
```

Review the example, file comparison, mobile layout, print view and tests. Commit source files only. A successful main workflow publishes GitHub Pages. Follow the [CoolCode lifecycle](https://github.com/jsdyer/jsdyer.github.io/blob/main/docs/tool-lifecycle.md) for catalogue and guide updates. Recheck the public examples after deployment.
