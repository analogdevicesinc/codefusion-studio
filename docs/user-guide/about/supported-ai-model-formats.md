---
description: Supported processors, cores, and AI model formats in CodeFusion Studio
author: Analog Devices
date: 2026-12-09
---

# Supported processors and model formats

CodeFusion Studio supports multiple AI model formats depending on the processor. Use the table below to check which formats are compatible with your selected device before adding models to your project.

| Processor                                                                                             | Supported AI models                                       | Supported cores                                                                           |
|-------------------------------------------------------------------------------------------------------|-----------------------------------------------------------|-------------------------------------------------------------------------------------------|
| [MAX32657](https://www.analog.com/en/products/MAX32657.html)                                          | TFLM[^tflm]                                               | Arm Cortex-M33                                                                            |
| [MAX32690](https://www.analog.com/en/products/MAX32690.html)                                          | TFLM                                                      | Arm Cortex-M4                                                                             |
| [MAX78002](https://www.analog.com/en/products/MAX78002.html)                                          | PyTorch[^pytorch] (CNN only), TFLM (M4 only)              | Arm Cortex-M4 + CNN Accelerator                                                           |
| [:octicons-link-external-24: Balletto B1](https://alifsemi.com/balletto-b1-series/){:target="_blank"} | TFLM (compiled with Vela[^vela])                          | Arm Cortex-M55 (HE) + Ethos-U55 neural processing unit (NPU)                              |
| [:octicons-link-external-24: Ensemble E4](https://alifsemi.com/ensemble-e4-series/){:target="_blank"} | TFLM (compiled with Vela)                                 | Arm Cortex-M55 (HP and HE) + Ethos-U55 and Ethos-U85 NPUs                                 |
| [:octicons-link-external-24: Ensemble E8](https://alifsemi.com/ensemble-e8-series/){:target="_blank"} | TFLM (compiled with Vela[^vela])                          | Arm Cortex-M55 (HP and HE) + Ethos-U55 and Ethos-U85 NPUs; Arm Cortex-A32 + Ethos-U85 NPU |
| [ADSP-21834 / 21834W](https://www.analog.com/en/products/adsp-21834.html)                             | TFLM                                                      | SHARC-FX                                                                                  |
| [ADSP-21835 / 21835W](https://www.analog.com/en/products/adsp-21835.html)                             | TFLM                                                      | SHARC-FX                                                                                  |
| [ADSP-21836 / 21836W](https://www.analog.com/en/products/adsp-21836.html)                             | TFLM                                                      | SHARC-FX                                                                                  |
| [ADSP-21837 / 21837W](https://www.analog.com/en/products/adsp-21837.html)                             | TFLM                                                      | SHARC-FX                                                                                  |
| [ADSP-SC834 / SC834W](https://www.analog.com/en/products/adsp-sc834.html)                             | TFLM                                                      | SHARC-FX + Arm Cortex-M33                                                                 |
| [ADSP-SC835 / SC835W](https://www.analog.com/en/products/adsp-sc835.html)                             | TFLM                                                      | SHARC-FX + Arm Cortex-M33                                                                 |

CodeFusion Studio supports the following file extensions:

- TFLM: `.tflite`, `.lite`
- PyTorch: `.pth.tar`

If you add a model with a file extension that isn't valid for the selected backend, CodeFusion Studio flags the model as not valid and lists the supported file extensions.

[^tflm]: TensorFlow Lite for Microcontrollers, a lightweight version of TensorFlow Lite optimized for embedded devices. See [:octicons-link-external-24: tensorflow/tflite-micro](https://github.com/tensorflow/tflite-micro){:target="_blank"}.  
[^vela]: Vela, the Arm compiler that optimizes TensorFlow Lite models for Arm Ethos-U NPUs. This backend accepts only `.tflite` files, not `.lite` files. For build options, see [Build](../cfsutil/ai/build.md#ethos-npu-vela-backend).
[^pytorch]: PyTorch, an open-source deep learning framework developed by Meta. See [:octicons-link-external-24: pytorch/pytorch](https://github.com/pytorch/pytorch){:target="_blank"}.
