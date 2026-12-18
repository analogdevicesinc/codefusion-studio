---
description: Physical hardware connections for debugging, profiling, and serial communication
author: Analog Devices
date: 2026-12-04
# Note: This page is linked from AI Hardware Profiling UI (ModelInstructions.tsx lines 83, 95)
---

# Connect hardware

This guide shows how to physically connect debuggers and serial cables to Analog Devices development boards. Find your board below for specific connection instructions.

## Before you start

Install the appropriate drivers for your debug probe and board:

- [Install Segger J-Link drivers](debug-drivers/install-jlink-drivers.md) (for J-Link debuggers)
- [Install ICE drivers](debug-drivers/install-ice-drivers.md) (for SHARC-FX ICE debuggers)
- [Install Olimex drivers](debug-drivers/install-olimex-drivers.md) (for Olimex JTAG probes)
- [Install CP210x USB to UART drivers](debug-drivers/install-cp210x-drivers.md) (for SHARC-FX serial output)

Use a data-capable USB cable — some cables are charge-only and won't let your computer recognize the debugger or board, which can cause flashing to fail.

## Board examples

Select your board below for specific connection instructions:

### MAX32690 (MAX32690EVKIT)

**Debug connection:**

- Connect to **J3** (10-pin SWD header)
- Debugger options:
    - Segger J-Link with 10-pin SWD ribbon cable
    - MAX32625PICO debugger with 10-pin SWD ribbon cable

**UART connection:**

- Connect USB cable to **CN2** (USB mini connector)
- Provides serial console output and profiling data

**Setup:**

The numbered labels in the diagram below correspond to the physical connections on the board (steps 1-3). Complete all connections before powering on.

1. Connect external debugger to **J3** (SWD header) using a 10-pin ribbon cable
2. Connect USB-A to Mini-USB cable to **CN2** (UART)
3. Connect debugger to your computer using USB and flip the power switch on the board to ON (board is powered through the CN2 USB connection)
4. Identify the serial port (see [Identify your serial port](#identify-your-serial-port))

![MAX32690 connection diagram](images/max32690-connections.png)

### MAX78002 (MAX78002EVKIT)

!!! note "Dual-core board"
    The MAX78002 has two processor cores: Arm Cortex-M4 and RISC-V. If you're debugging or developing for both cores, connect both debuggers. If you're only using one core, you only need to connect the debugger for that core.

**Debug connections:**

- **JH8 (SWD header):** Arm Cortex-M4 core
    - Use MAX32625PICO debugger or Segger J-Link
    - 10-pin SWD ribbon cable
- **JH5 (RV JTAG header):** RISC-V core
    - Use Olimex ARM-USB-OCD-H adapter with ARM-JTAG-20-10 converter
    - Pre-configured for RISC-V debugging
    - Only needed if debugging or profiling on the RISC-V core

**UART connection:**

- Connect USB cable to **CN2** (USB connector)
- Captures serial output from both cores

**Power:**

- Connect 5V power supply to **J1** (power input connector)
- External 5V power required - board is not USB-powered

**Setup:**

The numbered labels in the diagram below correspond to the physical connections on the board (steps 1-4). Complete all connections before powering on.

1. Connect 5V power supply cable to **J1**
2. Connect USB cable to **CN2** (UART)
3. Connect Arm debugger (MAX32625PICO or J-Link) to **JH8** (SWD header)
4. *For dual-core debugging:* Additionally connect RISC-V debugger (Olimex ARM-USB-OCD-H) to **JH5** (RV JTAG)
5. Connect debugger(s) to your computer using USB
6. Turn on the 5V power supply and flip the power switch on the board to ON
7. Identify the serial port (see [Identify your serial port](#identify-your-serial-port))

![MAX78002 connection setup](images/max78002-connections.png)

### MAX32657 (MAX32657EVKIT)

**Debug connection:**

- **On-board J-Link debugger** via USB-C connection to **J1** (default)
- External debugger options:
    - Segger J-Link with 10-pin SWD ribbon cable
    - MAX32625PICO debugger with 10-pin SWD ribbon cable

**UART connection:**

- Connect USB-C cable to **J1** (USB-C connector)
- Provides serial console output, profiling data, and board power

**Setup:**

1. Connect USB-C cable to **J1** and your computer
2. Identify the serial port (see [Identify your serial port](#identify-your-serial-port))

![MAX32657 connection diagram](images/max32657-connections.png)

!!! note "Advanced: External debugger"
    For advanced debugging scenarios, you can connect an external J-Link to **J3** (10-pin SWD header). If you experience conflicts with multiple debuggers, you can disable the on-board J-Link by removing the shunt on **JP6**. For details, see [Troubleshooting](troubleshooting.md#max32657-and-max32658-configure-for-an-external-j-link).

### Alif Ensemble E8 (DK-E8)

**Debug connection:**

- **On-board J-Link debugger** (J-Link On-Board E1) through the USB-C connector labeled **PRG USB**

**RTT output:**

Most Zephyr examples send console output over SEGGER Real-Time Transfer (RTT) through the on-board J-Link, so you don't need a serial port. When using RTT, leave **SW4** set to **SE**. See [RTT output](debug-interface.md#rtt-output).

**UART output:**

Examples that use a UART, such as UART Echo, send console output through the on-board USB-to-UART adapter. The adapter and debugger share the **PRG USB** connection, so you don't need a separate adapter or cable.

**SW4** selects which UART connects to the adapter. The default position, **SE**, connects to the Secure Enclave UART, which the Alif Security Toolkit uses. For UART output, set **SW4** to **U2** (UART2) for the M55_HE core or **U4** (UART4) for the M55_HP core.

**Setup:**

1. With the board unpowered, check that the configuration jumpers are in their default positions: **JP5** on pins 1-2 and **JP7** on pins 3-4. For details, see the [:octicons-link-external-24: Alif DK-E8 user guide](https://www.mouser.com/pdfDocs/AUGD0023-Ensemble-E8-DevKit-DK-E8-User-Guide-v10.pdf){:target="_blank"}.
2. Connect a USB-C data cable from your computer to the **PRG USB** connector (**J3**), on the underside of the board, at the corner. A green LED light activates next to the on-board debugger and the **SW4** switch.
3. Close any serial monitor before flashing or starting a debug session, and set **SW4** to **SE**. For examples that use a UART, set **SW4** to **U2** or **U4** after flashing or starting the debug session.
4. For examples that use a UART, identify the serial port (see [Identify your serial port](#identify-your-serial-port)).

![DK-E8 connection diagram showing the PRG USB-C connector (J3), the SW4 UART select switch, the SW1 reset button, and the D6 green LED](images/dk-e8-connections.png)

!!! warning
    Don't move, remove, or install jumpers while the board has power. This applies only to the jumpers. You can change **SW4** while the board is powered.

### Alif Balletto B1 (DK-B1)

The DK-B1 is a single-board kit that brings out all the signals of the Balletto B1 processor.

**Debug connection:**

- **On-board J-Link debugger** (J-Link On-Board E1) through the USB-C connector labeled **PRG USB**. J-Link tools list it as `J-Link-OB-E1-AlifSemi`.

**RTT output:**

Most Zephyr examples send console output over SEGGER Real-Time Transfer (RTT) through the on-board J-Link, so you don't need a serial port. When using RTT, leave **SW4** set to **SE**. See [RTT output](debug-interface.md#rtt-output).

**UART output:**

Examples that use a UART, such as UART Echo, send console output through the board's built-in USB-to-UART adapter. The adapter shares the debugger's **PRG USB** connection, so you don't need a separate adapter or cable.

**SW4** selects which UART connects to the adapter. The **SE** position connects to the Secure Enclave UART, which the Alif Security Toolkit uses, and **LP** connects to LPUART, the low-power UART. For UART output, set **SW4** to **U2** (UART2).

**Setup:**

1. Connect a USB-C data cable from your computer to the **PRG USB** connector (**J3**), on the left edge of the board.
2. Set the **SW1** power switch to **PWR ON**.
3. Close any serial monitor before flashing or starting a debug session, and set **SW4** to **SE**. For examples that use a UART, set **SW4** to **U2** after flashing or starting the debug session.
4. For examples that use a UART, identify the serial port (see [Identify your serial port](#identify-your-serial-port)).

![DK-B1 connection diagram showing the PRG USB-C connector (J3), the SW1 power switch, the SW4 UART select switch, the SW2 reset button, and the D2 green LED](images/dk-b1-connections.png)

!!! note
    On the DK-B1, **SW1** is the power switch and the **RESET** button is **SW2**.

### SHARC-FX (ADSP-SC835W with ICE Debugger)

**ICE emulator connection:**

- Required: ICE-1000, ICE-1500, or ICE-2000 emulator
- Connect ICE emulator to **P6** (JTAG header) using the ICE ribbon cable
- Connect ICE emulator to computer using USB

**Power and data connection:**

- Connect USB-C cable to **P1** (power and data)
- Provides board power and communication with the host computer

**UART drivers:**

The serial port on the board uses a Silicon Labs CP210x USB to UART bridge. To view serial output, [install the CP210x USB to UART drivers](debug-drivers/install-cp210x-drivers.md). Without them, your computer doesn't list the serial port.

**Boot mode:**

Set the **Boot Mode Select** rotary switch (**S1**) to **1**. This is the default position, and it's the position shown in the SHARC-FX connection diagram. Use boot mode 1 to debug, flash, and erase from CFS.

!!! note "Boot mode 1 and boot mode 0"
    Boot mode 1 is serial peripheral interface (SPI) controller boot. After a reset, the processor loads and runs the application stored in the on-board SPI flash. CFS flashes your application as an SPI boot image, so the application runs each time the board resets or powers on.

    Boot mode 0 is No boot. After a reset, the processor doesn't load an application. Code runs only when the debugger loads it.

    The CFS SHARC-FX templates don't use the other S1 positions. For all boot modes, see the [:octicons-link-external-24: ADSPSC835W-EV-SOM schematic](https://www.analog.com/media/en/technical-documentation/eval-board-schematic/adspsc835w-ev-som-schem.pdf){:target="_blank"}.

**Setup:**

The numbered labels in the diagram below correspond to the physical connections (steps 1-3).

1. Connect USB-C cable to **P1** (power and data)
2. Connect ICE emulator to computer using USB
3. Connect ICE ribbon cable to **P6** (JTAG header on board)

![SHARC-FX connection diagram](images/sharc-fx-connections.png)

!!! note
    SHARC-FX debugging requires additional configuration including ICE model selection and toolchain setup. For complete instructions, see [Debug a SHARC-FX application](debug-sharc-fx.md).

## Identify your serial port

After connecting the UART cable, identify which serial port your board is using:

**Windows:** Open Device Manager → Ports (COM & LPT) → note the COM port (e.g., `COM3`). Alternatively, run `mode` in Command Prompt or PowerShell to list available serial devices (note that it may not list all devices).

**macOS:** Run `ls /dev/tty.*` in Terminal → look for `/dev/tty.usbserial-*` or `/dev/tty.usbmodem*`

**Linux:** Run `ls /dev/ttyUSB* /dev/ttyACM*` in terminal → look for `/dev/ttyUSB0` or `/dev/ttyACM0`

!!! tip
    Unsure which port? Disconnect the UART cable, note which ports disappear, then reconnect.

## Troubleshooting

**Issue**: Multiple serial ports appear and I'm unsure which to use

- Disconnect the UART cable, note which ports disappear, then reconnect
- Check board documentation for UART port COM number assignment
- Try each port - the correct one will show application output when your program runs

**Issue**: Debug probe not recognized by my computer

- Verify debug probe drivers are installed correctly
- Connect the debug probe directly to a USB port on your computer — USB hubs and docking stations can prevent the probe from being recognized
- Try a different USB cable or USB port on your computer — some USB cables are charge-only and don't carry data
- Check that the debug probe has power (look for LED indicators)
- For J-Link, ensure you're using an official Segger probe or compatible clone

**Issue**: Can't see serial port in Device Manager / `/dev/tty.*`

- Verify the USB cable is connected to the UART port, not just the power port
- Some USB cables are power-only and don't carry data - try a different cable
- Check that board is powered on
- On Linux, ensure you have permissions to access serial ports (add user to `dialout` group)
- Driver may be needed for USB-to-UART chip on your board (check board documentation). For SHARC-FX boards, install the [CP210x USB to UART drivers](debug-drivers/install-cp210x-drivers.md).

**Issue**: Board appears to be stuck or not responding

- Try power cycling the board (disconnect power/USB, wait 5 seconds, reconnect)
- Some boards have a reset button - try pressing it
- Check that you're using the correct power supply voltage (5V vs 3.3V)
- Verify no short circuits or loose connections

## Next steps

With your hardware connected, you can proceed with:

- [Debug an application](debug-an-application.md) - Start an interactive debugging session
- [Deploy and profile an AI model](../workspaces/deploy-and-profile-ai-model.md) - Deploy AI models and capture profiling data
- [View serial output](debug-interface.md#serial-output) - Monitor console output using Serial Monitor tools
