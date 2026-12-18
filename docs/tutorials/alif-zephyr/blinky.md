---
description: Build, flash, and debug the Blinky example on the Alif Ensemble E8 DK-E8 or Balletto B1 DK-B1 using Zephyr in CodeFusion Studio
author: Analog Devices
date: 2026-11-27
---

# Blinky

Run Blinky first to verify your board by blinking an LED and printing messages to the console. The steps are the same on the DK-E8 and the DK-B1, except where tabs show the differences.

Before you begin, complete the [prerequisites](index.md#prerequisites).

!!! note "Keep SW4 on SE"
    The DK-E8 and DK-B1 use one USB-C connector (**PRG USB**) for flashing, debugging, and console output. Flashing uses the Secure Enclave (SE) UART, so set the **SW4** switch to **SE** before you start and leave it there. Blinky sends its console output over SEGGER Real-Time Transfer (RTT) through the J-Link debug probe, so you don't need to change **SW4** to view it.

    ![SW4 slide switch on the DK-E8 with the SE, U2, and U4 positions labeled](./images/dk-e8-sw-4.png)

    The image shows the DK-E8. The **SW4** switch on the DK-B1 also has an **SE** position.

    For switch locations, see [Connect hardware](../../user-guide/debugging/connect-hardware.md#alif-ensemble-e8-dk-e8) for the DK-E8 or [Connect hardware](../../user-guide/debugging/connect-hardware.md#alif-balletto-b1-dk-b1) for the DK-B1.

## Create the Blinky workspace

[Create a new workspace](../../user-guide/workspaces/create-new-workspace.md) using the **Zephyr Single Core Blinky** template and the device and board for your kit:

=== "DK-E8"

    Select the **AE822FA0E5597LS0** device and the **DevKit-E8** board.

=== "DK-B1"

    Select the **AB1C1F4M51820PH0** device and the **DevKit-B1** board.

The workspace contains one project, `CM55_HE`, which targets the high-efficiency Cortex-M55 core.

## Build Blinky

1. Select the **CFS icon** ![CFS icon](../../user-guide/about/images/cfs-icon-light.png#only-light) ![CFS icon](../../user-guide/about/images/cfs-icon-dark.png#only-dark) in the **Activity Bar** to open the CFS sidebar. In the [**Actions**](../../user-guide/about/navigation.md#4-actions) view, select **Pristine build (CM55_HE)** to build the project.

2. Confirm that the build completes successfully. The terminal output shows the link step for `zephyr/zephyr.elf`, a memory usage table, and a final line that generates files for your board, similar to the following:

    === "DK-E8"

        ```text
        [146/146] Linking C executable zephyr/zephyr.elf
        Memory region         Used Size  Region Size  %age Used
                   FLASH:       62384 B      5632 KB      1.08%
                     RAM:        6376 B       256 KB      2.43%
                   SRAM0:          0 GB         4 MB      0.00%
         HOST_PERIPHERAL:          0 GB        16 MB      0.00%
                   SRAM1:          0 GB         4 MB      0.00%
                IDT_LIST:          0 GB        32 KB      0.00%
        Generating files from .../CM55_HE/build/zephyr/zephyr.elf for board: alif_e8_dk
        ```

    === "DK-B1"

        ```text
        [144/144] Linking C executable zephyr/zephyr.elf
        Memory region         Used Size  Region Size  %age Used
                   FLASH:       62040 B      1824 KB      3.32%
                     RAM:        8144 B      1496 KB      0.53%
                    ITCM:          0 GB       512 KB      0.00%
           RESERVED_DTCM:          0 GB        40 KB      0.00%
                    DTCM:          0 GB      1496 KB      0.00%
                IDT_LIST:          0 GB        32 KB      0.00%
        Generating files from .../CM55_HE/build/zephyr/zephyr.elf for board: alif_b1_dk
        ```

## Flash and run

The **Flash & run (JLink)** action flashes the board with the Alif Security Toolkit over the SE UART. It then starts a J-Link GDB server, which you use to view the RTT output and to debug.

1. Set **SW4** to **SE**.

2. In the **Actions** view, select **Flash & run (JLink) (CM55_HE)**.

3. The task finds the serial port of your board and reports it:

    ```text
    Configuring SE tools for AE822FA0E5597LS0...
    SE-UART port set to /dev/cu.usbmodem0012199793521.
    ```

    If more than one board of the same type is connected, the terminal lists the ports. Enter the number of the port for the board you want to flash.

4. Wait for the flash to complete. The terminal output reports the application and its table of contents at 100%, similar to the following:

    ```text
    [INFO] /dev/cu.usbmodem0012199793521 open Serial port success
    [INFO] Detected Device:
    Part# AE822FA0E5597LS0 - Rev:  A1
    ...
    Download Image
    build/images/zephyr.bin         [####################]100%: 62384/62384 bytes
    ...
    Download Image
    build/AppTocPackage.bin         [####################]100%: 15872/15872 bytes
    ```

    On the DK-B1, the detected part is `AB1C1F4M51820PH0`.

When the flash finishes, an LED on the board blinks:

=== "DK-E8"

    The green LED labeled **D6** next to the **RESET** button (**SW1**) blinks.

    ![DK-E8 with the PRG USB-C connector (J3), the SW4 UART select switch, the SW1 reset button, and the blinking D6 green LED labeled](../../user-guide/debugging/images/dk-e8-connections.png)

=== "DK-B1"

    The green LED labeled **D2** blinks. It is next to the **U12** chip.

    ![DK-B1 with the PRG USB-C connector (J3), the SW1 power switch, the SW4 UART select switch, the SW2 reset button, and the blinking D2 green LED labeled](../../user-guide/debugging/images/dk-b1-connections.png)

## View the RTT output

Blinky prints a message each time the LED toggles. After the flash, the **flash & run (JLink)** task leaves a J-Link GDB server running in the background, which serves the RTT output on TCP port `19021`.

1. Select the **Serial Monitor** tab in the panel, next to the **Terminal** and **Output** tabs.
2. Set **Monitor Mode** to **TCP**.
3. Enter `localhost` as the host and `19021` as the port.
4. Select **Start Monitoring**.

5. Confirm that the monitor prints `LED state: ON` and `LED state: OFF` once per second:

    ```text
    *** Booting Zephyr OS build 70e2551a2477 ***
    LED state: OFF
    LED state: ON
    LED state: OFF
    ```

For other ways to view RTT output, such as the SEGGER J-Link RTT Viewer, see [RTT output](../../user-guide/debugging/debug-interface.md#rtt-output).

Only one program can connect to the RTT output at a time. Each flash restarts the GDB server, which disconnects the Serial Monitor. After each flash, select **Start Monitoring** again.

## Modify and debug

1. In the **Explorer**, open `CM55_HE/src/main.c`, find the line that defines `SLEEP_TIME_MS`, and change the default from `1000` to `300` to make the LED blink faster.
2. Rebuild the project.
3. Set a breakpoint on the `printf` line in `main()` by selecting the gutter next to the line number.
4. Select the **Run and Debug** icon ![Run & Debug](../../user-guide/debugging/images/run-and-debug-icon-dark.png#only-dark) ![Run & Debug](../../user-guide/debugging/images/run-and-debug-icon-light.png#only-light) on the **Activity Bar**.
5. From the menu, select the **CFS: Debug with JlinkGDBServer and JLink (ARM Embedded)** configuration.
6. Select the **Start Debugging** icon (green play button) or press **F5**.

    Before the debugger attaches, CodeFusion Studio runs the **flash & run (JLink)** task, which builds and flashes the project. The debugger then connects to the GDB server that the task starts, so RTT output keeps working while you debug.

7. When the debugger stops at the start of `main()`, select **Start Monitoring** in the Serial Monitor (TCP mode, `localhost`, port `19021`). Select **Continue** to run to the breakpoint. Each pass through the loop prints a line to the monitor.

    ![The debugger stopped at the breakpoint on the printf line in main.c, with the Serial Monitor showing LED state messages](./images/blinky-debug-dark.png#only-dark "Debugging Blinky")
    ![The debugger stopped at the breakpoint on the printf line in main.c, with the Serial Monitor showing LED state messages](./images/blinky-debug-light.png#only-light "Debugging Blinky")

While the debugger is paused, you can also run the scripts in the **GDB Toolbox** view, such as **Dump Registers**. The output appears in the **Debug Console**.

For more on breakpoints, variable inspection, and stepping, see [Debug an application](../../user-guide/debugging/debug-an-application.md). CFS also includes additional debugging tools. See [Debug tools](../../user-guide/debugging/debug-tools/index.md).

## Troubleshooting

| Symptom | Cause and fix |
| ------- | ------------- |
| `No matching ports found for <part>.` | The flash task can't find a board that matches the workspace device. Check that the board is connected and **SW4** is on **SE**, then flash again. |
| `openSerial failed for <port>` | Another program has the serial port open, such as a Serial Monitor in **Serial** mode. Close it, then flash again. |
| `Target did not respond` | The flash can't reach the Secure Enclave. Set **SW4** to **SE**. If the error continues, disconnect and reconnect the USB cable, then flash again. |
| `WARNING: the SIZE of build/images/zephyr.bin is NOT multiple of 16 bytes` | Expected for some builds. The tool pads the binary automatically, and the flash continues. |
| `readSerial reporting disconnected` | The USB connection dropped during the flash. Use a USB-C data cable connected directly to your computer, then flash again. |
| No RTT output in the Serial Monitor | The monitor disconnects each time you flash. Select **Start Monitoring** again. Check that **Monitor Mode** is **TCP**, the host is `localhost`, and the port is `19021`. Only one program can connect at a time, so close the J-Link RTT Viewer if it's open. |
| `Could not find a configuration file for package "Zephyr-sdk" that is compatible with requested version` | The wrong `zephyr_arm_toolchain` version is installed. Install `zephyr_arm_toolchain` 0.17.0, then build again. See [Prerequisites](index.md#prerequisites). |
