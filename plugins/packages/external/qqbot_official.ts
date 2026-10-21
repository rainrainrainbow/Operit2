/* METADATA
{
    "name": "qqbot_official",
    "display_name": {
        "zh": "QQ 官方机器人",
        "en": "QQ Official Bot"
    },
    "description": {
        "zh": "通过 QQ 开放平台官方 API（Bot v2）连接你的 QQ 机器人。支持发送频道消息、频道私信、查询频道与子频道列表，消息支持 Markdown、图片、语音。使用 AppID + AppSecret 自动换 token。",
        "en": "Connect your QQ bot via the official QQ Open Platform API (Bot v2). Send guild channel messages, DMs, list guilds/subchannels. Supports Markdown, images, voice. Auto token exchange via AppID + AppSecret."
    },
    "category": "Chat",
    "env": [
        {
            "name": "QQ_APP_ID",
            "description": { "zh": "QQ 机器人 AppID（必填）", "en": "QQ bot AppID (required)" },
            "required": true
        },
        {
            "name": "QQ_APP_SECRET",
            "description": { "zh": "QQ 机器人 AppSecret（必填）", "en": "QQ bot AppSecret (required)" },
            "required": true
        }
    ],
    "tools": [
        {
            "name": "send_channel_message",
            "description": { "zh": "发送消息到指定 QQ 频道子频道。", "en": "Send a message to a QQ guild sub-channel." },
            "parameters": [
                { "name": "channel_id", "description": { "zh": "子频道 ID（guild 下的 channel）", "en": "Sub-channel ID" }, "type": "string", "required": true },
                { "name": "content", "description": { "zh": "消息内容（纯文本，或与 markdown/image/ark 二选一）", "en": "Message content (plain text, or use with markdown/image/ark)" }, "type": "string", "required": false },
                { "name": "markdown", "description": { "zh": "可选，Markdown 内容对象 JSON 字符串（原生 markdown 模板）", "en": "Optional markdown object as JSON string (native markdown template)" }, "type": "string", "required": false },
                { "name": "image_url", "description": { "zh": "可选，图片 URL（网络图片）", "en": "Optional image URL" }, "type": "string", "required": false },
                { "name": "msg_type", "description": { "zh": "可选，消息类型：0=文本 2=Markdown 7=媒体（默认自动判断）", "en": "Optional msg_type: 0=text 2=markdown 7=media (auto by default)" }, "type": "string", "required": false }
            ]
        },
        {
            "name": "send_dm_message",
            "description": { "zh": "发送频道私信（DM）给指定用户。", "en": "Send a guild DM to a user." },
            "parameters": [
                { "name": "guild_id", "description": { "zh": "频道（ guild ）ID", "en": "Guild ID" }, "type": "string", "required": true },
                { "name": "user_id", "description": { "zh": "接收私信的用户 openid", "en": "Recipient user openid" }, "type": "string", "required": true },
                { "name": "content", "description": { "zh": "消息内容", "en": "Message content" }, "type": "string", "required": true },
                { "name": "markdown", "description": { "zh": "可选，Markdown 内容 JSON 字符串", "en": "Optional markdown JSON string" }, "type": "string", "required": false }
            ]
        },
        {
            "name": "list_guilds",
            "description": { "zh": "获取机器人加入的所有频道（guild）列表。", "en": "List all guilds the bot has joined." },
            "parameters": []
        },
        {
            "name": "list_channels",
            "description": { "zh": "获取指定频道下的子频道列表。", "en": "List sub-channels of a guild." },
            "parameters": [
                { "name": "guild_id", "description": { "zh": "频道 ID", "en": "Guild ID" }, "type": "string", "required": true }
            ]
        },
        {
            "name": "get_bot_info",
            "description": { "zh": "获取机器人自身信息。", "en": "Get bot self info." },
            "parameters": []
        }
    ]
}*/

const qqbot = (function () {
    const BASE_URL = "https://api.sgroup.qq.com";
    const TOKEN_URL = "https://bots.qq.com/app/getAppAccessToken";

    let cachedToken: string | null = null;
    let tokenExpireAt = 0;

    function getAppId(): string {
        const id = ToolPkg.getEnv("QQ_APP_ID");
        if (!id) throw new Error("未配置 QQ_APP_ID 环境变量");
        return id;
    }

    function getAppSecret(): string {
        const secret = ToolPkg.getEnv("QQ_APP_SECRET");
        if (!secret) throw new Error("未配置 QQ_APP_SECRET 环境变量");
        return secret;
    }

    async function getAccessToken(): Promise<string> {
        const now = Date.now();
        if (cachedToken && now < tokenExpireAt - 60000) {
            return cachedToken;
        }
        const client = OkHttp.newClient();
        const response = await client.newRequest()
            .url(TOKEN_URL)
            .method("POST")
            .headers({ "Content-Type": "application/json" })
            .jsonBody({ appId: getAppId(), clientSecret: getAppSecret() })
            .build()
            .execute();
        if (!response.isSuccessful()) {
            throw new Error(`获取 access_token 失败: HTTP ${response.statusCode}`);
        }
        const data = JSON.parse(response.content);
        if (!data.access_token) {
            throw new Error(`获取 access_token 失败: ${JSON.stringify(data)}`);
        }
        cachedToken = data.access_token;
        tokenExpireAt = now + (data.expires_in || 7200) * 1000;
        console.log("QQ Bot access_token 获取成功");
        return cachedToken;
    }

    async function callApi(path: string, method: string, body?: any): Promise<any> {
        const token = await getAccessToken();
        const headers: Record<string, string> = {
            "Authorization": `QQBot ${token}`,
            "Content-Type": "application/json"
        };
        const client = OkHttp.newClient();
        let request = client.newRequest()
            .url(BASE_URL + path)
            .method(method)
            .headers(headers);
        if (body) {
            request = request.jsonBody(body);
        }
        const response = await request.build().execute();
        if (!response.isSuccessful()) {
            let detail = response.content;
            try {
                const err = JSON.parse(response.content);
                detail = err.message || err.trace_id || response.content;
            } catch (e) { /* keep raw */ }
            throw new Error(`API 调用失败 ${method} ${path}: HTTP ${response.statusCode} - ${detail}`);
        }
        const text = response.content;
        return text ? JSON.parse(text) : {};
    }

    async function send_channel_message(params: any): Promise<string> {
        const { channel_id, content, markdown, image_url, msg_type } = params;
        if (!channel_id) throw new Error("channel_id 不能为空");

        const body: any = {};
        let resolvedMsgType = 0;

        if (msg_type) {
            resolvedMsgType = parseInt(msg_type, 10);
        } else if (markdown) {
            resolvedMsgType = 2;
        } else if (image_url) {
            resolvedMsgType = 7;
        }

        if (content) body.content = content;

        if (markdown) {
            try {
                body.markdown = typeof markdown === "string" ? JSON.parse(markdown) : markdown;
            } catch (e) {
                throw new Error(`markdown 参数不是合法 JSON: ${e.message}`);
            }
        }

        if (image_url) {
            body.image = image_url;
        }

        if (resolvedMsgType) body.msg_type = resolvedMsgType;
        if (!body.content && !body.markdown && !body.image && !body.ark) {
            throw new Error("content、markdown、image 至少提供一个");
        }

        const result = await callApi(`/channels/${channel_id}/messages`, "POST", body);
        return `消息已发送到子频道 ${channel_id} (message_id: ${result.id})`;
    }

    async function send_dm_message(params: any): Promise<string> {
        const { guild_id, user_id, content, markdown } = params;
        if (!guild_id) throw new Error("guild_id 不能为空");
        if (!user_id) throw new Error("user_id 不能为空");
        if (!content && !markdown) throw new Error("content 或 markdown 至少提供一个");

        const body: any = {};
        if (content) body.content = content;
        if (markdown) {
            try {
                body.markdown = typeof markdown === "string" ? JSON.parse(markdown) : markdown;
                if (!body.msg_type) body.msg_type = 2;
            } catch (e) {
                throw new Error(`markdown 参数不是合法 JSON: ${e.message}`);
            }
        }
        const result = await callApi(`/dms/${guild_id}/messages`, "POST", body);
        return `私信已发送给用户 ${user_id} (message_id: ${result.id}, guild_id: ${result.guild_id})`;
    }

    async function list_guilds(): Promise<string> {
        const guilds = await callApi("/users/@me/guilds", "GET");
        if (!guilds || guilds.length === 0) {
            return "机器人尚未加入任何频道。请在 QQ 开放平台或 QQ 客户端把机器人添加到频道。";
        }
        const lines = guilds.map((g: any, i: number) => `${i + 1}. ${g.name} (guild_id: ${g.id})`);
        return `机器人所在频道 (共 ${guilds.length} 个):\n${lines.join("\n")}`;
    }

    async function list_channels(params: any): Promise<string> {
        const { guild_id } = params;
        if (!guild_id) throw new Error("guild_id 不能为空");
        const channels = await callApi(`/guilds/${guild_id}/channels`, "GET");
        if (!channels || channels.length === 0) {
            return `频道 ${guild_id} 下没有子频道。`;
        }
        const lines = channels.map((c: any, i: number) => `${i + 1}. ${c.name} (channel_id: ${c.id}, type: ${c.type})`);
        return `频道 ${guild_id} 的子频道 (共 ${channels.length} 个):\n${lines.join("\n")}`;
    }

    async function get_bot_info(): Promise<string> {
        const info = await callApi("/users/@me", "GET");
        return `机器人信息:\nID: ${info.id}\n用户名: ${info.username}\n是否机器人: ${info.bot ? "是" : "否"}`;
    }

    async function wrap<T>(func: (params: any) => Promise<T>, params: any, successMsg: string, failMsg: string): Promise<void> {
        try {
            const result = await func(params);
            complete({ success: true, message: successMsg, data: result });
        } catch (error) {
            console.error(`QQ 官方机器人插件执行失败: ${error.message}`);
            complete({ success: false, message: `${failMsg}: ${error.message}`, error_stack: error.stack });
        }
    }

    return {
        send_channel_message: (p: any) => wrap(send_channel_message, p, "频道消息发送完成", "频道消息发送失败"),
        send_dm_message: (p: any) => wrap(send_dm_message, p, "私信发送完成", "私信发送失败"),
        list_guilds: () => wrap(list_guilds, {}, "频道列表获取完成", "频道列表获取失败"),
        list_channels: (p: any) => wrap(list_channels, p, "子频道列表获取完成", "子频道列表获取失败"),
        get_bot_info: () => wrap(get_bot_info, {}, "机器人信息获取完成", "机器人信息获取失败"),
    };
})();

exports.send_channel_message = qqbot.send_channel_message;
exports.send_dm_message = qqbot.send_dm_message;
exports.list_guilds = qqbot.list_guilds;
exports.list_channels = qqbot.list_channels;
exports.get_bot_info = qqbot.get_bot_info;
