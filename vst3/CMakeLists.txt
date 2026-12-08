cmake_minimum_required(VERSION 3.25)

# Path to Steinberg's VST3 SDK (https://github.com/steinbergmedia/vst3sdk). The vocoder project's copy is used.
set(VST3_SDK "${CMAKE_CURRENT_SOURCE_DIR}/../../vocoder-build/vst3sdk" CACHE PATH "VST3 SDK folder")

set(SMTG_ENABLE_VST3_PLUGIN_EXAMPLES OFF CACHE BOOL "" FORCE)
set(SMTG_ENABLE_VST3_HOSTING_EXAMPLES OFF CACHE BOOL "" FORCE)
set(SMTG_ENABLE_VSTGUI_SUPPORT OFF CACHE BOOL "" FORCE)
set(SMTG_CREATE_PLUGIN_LINK OFF CACHE BOOL "" FORCE)

project(KniftyDrums VERSION 1.1.0 LANGUAGES C CXX)

add_subdirectory(${VST3_SDK} ${PROJECT_BINARY_DIR}/vst3sdk)
smtg_enable_vst3_sdk()

smtg_add_vst3plugin(KniftyDrums
    source/plugin.cpp
    source/drums.h
    source/kit_table.h
    source/webpanel.h
    source/json.h
    ${VST3_SDK}/public.sdk/source/vst/vstsinglecomponenteffect.cpp
)
target_link_libraries(KniftyDrums PRIVATE sdk)
target_compile_features(KniftyDrums PRIVATE cxx_std_17)
# The engine must add and multiply exactly as the JS does: no merged multiply-adds.
target_compile_options(KniftyDrums PRIVATE -ffp-contract=off)

# The window: WebView2 (Microsoft's SDK, unpacked beside the guitar's build; see README) showing the page itself.
set(WEBVIEW2_SDK "${CMAKE_CURRENT_SOURCE_DIR}/../../guitar-build/webview2/pkg" CACHE PATH "WebView2 SDK folder (the unpacked NuGet package)")
target_include_directories(KniftyDrums PRIVATE "${WEBVIEW2_SDK}/build/native/include")
target_link_libraries(KniftyDrums PRIVATE shlwapi ole32 shell32)
# the page, unchanged, with ui/host.js beside it; the loader DLL beside the plugin.
set(UI_DIR "$<TARGET_FILE_DIR:KniftyDrums>/../Resources/ui")
add_custom_target(KniftyDrumsWindow ALL
    COMMAND ${CMAKE_COMMAND} -E make_directory "${UI_DIR}"
    COMMAND ${CMAKE_COMMAND} -E copy_if_different "${CMAKE_CURRENT_SOURCE_DIR}/../index.html" "${CMAKE_CURRENT_SOURCE_DIR}/../drums.js" "${CMAKE_CURRENT_SOURCE_DIR}/../patterns.js" "${CMAKE_CURRENT_SOURCE_DIR}/../presets.js" "${CMAKE_CURRENT_SOURCE_DIR}/../app.js" "${CMAKE_CURRENT_SOURCE_DIR}/ui/host.js" "${UI_DIR}"
    COMMAND ${CMAKE_COMMAND} -E copy_if_different "${WEBVIEW2_SDK}/build/native/x64/WebView2Loader.dll" "$<TARGET_FILE_DIR:KniftyDrums>"
    COMMAND ${CMAKE_COMMAND} -E copy_if_different "${WEBVIEW2_SDK}/LICENSE.txt" "$<TARGET_FILE_DIR:KniftyDrums>/../Resources/WebView2-LICENSE.txt"
    VERBATIM)
add_dependencies(KniftyDrumsWindow KniftyDrums)

if(MINGW)
    # Steinberg's validator starts at wmain, which MinGW only links with -municode
    target_link_options(validator PRIVATE -municode -static)
    # without -static the tool looks for MinGW's runtime DLLs and may find another program's older copy
    target_link_options(moduleinfotool PRIVATE -static)
    # one self-contained DLL: no MinGW runtime files needed next to Cubase
    target_link_options(KniftyDrums PRIVATE -static -static-libgcc -static-libstdc++)
endif()

# The engine alone, for comparing with the JS (see test/port_test.js)
add_executable(port_test test/port_test.cpp)
target_compile_features(port_test PRIVATE cxx_std_17)
target_compile_options(port_test PRIVATE -ffp-contract=off)

# Test host: plays notes through the built plugin the way a host does (see test/offline_host.cpp)
add_executable(offline_host test/offline_host.cpp ${VST3_SDK}/public.sdk/source/vst/hosting/module_win32.cpp)
target_link_libraries(offline_host PRIVATE sdk_hosting)
target_compile_features(offline_host PRIVATE cxx_std_17)
if(MINGW)
    target_link_options(port_test PRIVATE -static)
    target_link_options(offline_host PRIVATE -static)
endif()

# Live host for trying the window outside Cubase (see test/editor_host.cpp)
add_executable(editor_host test/editor_host.cpp ${VST3_SDK}/public.sdk/source/vst/hosting/module_win32.cpp)
target_link_libraries(editor_host PRIVATE sdk_hosting ole32 user32)
target_compile_features(editor_host PRIVATE cxx_std_17)
if(MINGW)
    target_link_options(editor_host PRIVATE -static -mwindows)
endif()
