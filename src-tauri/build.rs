fn main() {
    // tauri-build >= 2.8 links the Windows resource (including the Common-Controls v6
    // app manifest) into every target, so integration test executables using
    // MockRuntime get the activation manifest without extra linker arguments.
    tauri_build::build();
}
