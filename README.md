# Local Model Fit

Find language models that fit your computer, compare their memory requirements, or plan a hardware upgrade. Local Model Fit runs entirely in the browser and works offline.

**[Download the standalone calculator](https://github.com/AakashKay/local-model-fit/raw/refs/heads/main/index.html)** and open `index.html` in a modern browser. All fonts, graphics, model data and calculations are included in that one file.

<p align="center">
  <img src="src/assets/processor.webp" alt="Processor with a mint layered emblem and circuit traces" width="560">
</p>

## Find models for your hardware

1. Choose a preset or enter your installed RAM and VRAM. Pick **Unified** for systems that share memory between the CPU and GPU.
2. Set aside memory for your operating system and other apps under **Reserves & storage**. Enter free disk space if you want a storage check.
3. Select a weight precision and context window. Filter the results, select a row to see a breakdown or choose **Compare** to evaluate two models side by side.

## Plan hardware for a model

Select **Plan hardware** and choose one of the [18 catalog models](CATALOG.md) or enter a custom transformer architecture. Supply the actual weight file size for a more accurate estimate. Try reducing context length, cache precision or simultaneous sessions to see how much memory each change saves.

## Interpret the estimates

The low end of the range includes model weights, the key/value cache and a small runtime buffer. The high end includes a larger buffer and your chosen headroom. **How it works** explains each assumption.

| Result | Meaning |
| --- | --- |
| GPU, CPU or unified fit | The full planning estimate fits the selected memory. |
| Tight fit | Only the lean estimate fits, or storage is close to the limit. |
| CPU fallback | The weights and runtime fit in system RAM. CPU inference may be slower. |
| Split uncertain | The runtime would need to split work between RAM and VRAM. Test the specific setup. |
| No fit | Check the memory, storage or context limit shown for the model. |

Estimates cover one text model with conventional full attention. They include all stored experts in mixture-of-experts models. Performance, runtime support and quantized file sizes vary. Models with hybrid or compressed caches can require different calculations.

The planner never detects your hardware or saves your entries. External model cards and documentation open only when selected.

## Development

The build uses Node.js built-in modules. Run `node build.cjs` to regenerate the standalone page from `src/`. For the full test suite, use Node.js 22.12+ or 24+ and npm.

```sh
npm ci
npm run build
npm test
```

- [Calculator](src/calculator.js) contains the estimation and compatibility logic.
- [Catalog](src/catalog.json) holds the model configurations. See [source notes](CATALOG.md) for parameter counts and references.
- [Page](src/page.html), [styles](src/style.css) and [interactions](src/ui.js) define the interface.

## Assets

[Inter](src/assets/inter-license.txt) is distributed under the SIL Open Font License. The model-provider icons come from [Lobe Icons](src/assets/marks/SOURCES.txt) under the [MIT license](src/assets/marks/LICENSE.txt). Provider marks belong to their respective owners. The processor illustration was generated for Local Model Fit.
