use argon2::{hash_raw, Config, Variant, Version};
use keyring::Entry;
use rand::RngCore;

const KEYRING_SERVICE: &str = "com.nikolas.spotify-dj-sorter";
const KEYRING_ACCOUNT: &str = "stronghold-vault-password";

/// Derives the Stronghold vault encryption key from a password string.
/// Called by the stronghold plugin itself; the password comes from
/// `get_or_create_vault_password`, never typed by the user.
fn hash_vault_password(password: &[u8]) -> Vec<u8> {
    let config = Config {
        lanes: 4,
        mem_cost: 10_000,
        time_cost: 10,
        variant: Variant::Argon2id,
        version: Version::Version13,
        ..Default::default()
    };
    let salt = b"spotify-dj-sorter-stronghold-salt";
    hash_raw(password, salt, &config).expect("failed to hash stronghold password")
}

/// Returns a per-machine random password used to unlock the local Stronghold
/// vault (which in turn holds the Spotify refresh token). The password itself
/// lives in the OS credential store (Windows Credential Manager / macOS
/// Keychain / Secret Service), never on disk in plaintext, and never leaves
/// this machine.
#[tauri::command]
fn get_or_create_vault_password() -> Result<String, String> {
    let entry = Entry::new(KEYRING_SERVICE, KEYRING_ACCOUNT).map_err(|e| e.to_string())?;

    if let Ok(existing) = entry.get_password() {
        return Ok(existing);
    }

    let mut bytes = [0u8; 32];
    rand::thread_rng().fill_bytes(&mut bytes);
    let password = bytes.iter().map(|b| format!("{:02x}", b)).collect::<String>();

    entry.set_password(&password).map_err(|e| e.to_string())?;
    Ok(password)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_oauth::init())
        .plugin(tauri_plugin_stronghold::Builder::new(|password| hash_vault_password(password.as_bytes())).build())
        .invoke_handler(tauri::generate_handler![get_or_create_vault_password])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
