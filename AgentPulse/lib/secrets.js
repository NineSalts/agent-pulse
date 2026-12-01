import Secret from 'gi://Secret?version=1';

const SCHEMA_NAME = 'org.gnome.shell.extensions.agent-pulse.ProviderKey';

function schema() {
    return new Secret.Schema(SCHEMA_NAME, Secret.SchemaFlags.NONE, {
        provider: Secret.SchemaAttributeType.STRING,
    });
}

function attributes(provider) {
    return {provider};
}

export function lookupProviderKey(provider, cancellable = null) {
    return new Promise((resolve, reject) => {
        Secret.password_lookup(schema(), attributes(provider), cancellable, (_source, result) => {
            try {
                resolve(Secret.password_lookup_finish(result) ?? null);
            } catch (error) {
                reject(error);
            }
        });
    });
}

export function storeProviderKey(provider, key, cancellable = null) {
    return new Promise((resolve, reject) => {
        Secret.password_store(
            schema(), attributes(provider), Secret.COLLECTION_DEFAULT,
            `Agent Pulse · ${provider}`, key, cancellable,
            (_source, result) => {
                try {
                    resolve(Secret.password_store_finish(result));
                } catch (error) {
                    reject(error);
                }
            }
        );
    });
}

export function clearProviderKey(provider, cancellable = null) {
    return new Promise((resolve, reject) => {
        Secret.password_clear(schema(), attributes(provider), cancellable, (_source, result) => {
            try {
                resolve(Secret.password_clear_finish(result));
            } catch (error) {
                reject(error);
            }
        });
    });
}
