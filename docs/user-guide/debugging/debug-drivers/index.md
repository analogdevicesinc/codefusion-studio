---
description: Install debug probe drivers for CodeFusion Studio
author: Analog Devices
date: 2026-12-02
---

# Install drivers

Before debugging applications on hardware, install the appropriate drivers for your debug probe. Different development boards and processor architectures require specific debugger types. Some boards also need a driver for their USB to UART bridge so that your computer lists the serial port on the board.

Select the driver installation guide for your debug probe or board:

- [Install Olimex JTAG drivers](install-olimex-drivers.md) - For RISC-V debugging
- [Install Segger J-Link drivers](install-jlink-drivers.md) - For J-Link debugging
- [Install ICE drivers](install-ice-drivers.md) - For SHARC-FX debugging
- [Install CP210x USB to UART drivers](install-cp210x-drivers.md) - For SHARC-FX serial output

After installing drivers, proceed to [Connect hardware](../connect-hardware.md) for detailed board connection instructions.
