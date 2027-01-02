using System.Text.RegularExpressions;
using Eshragh.BuildingBlocks.Contracts.Common;
using Eshragh.BuildingBlocks.Infrastructure.Security;
using Eshragh.ProfileActivity.Service.Data;
using Microsoft.EntityFrameworkCore;

namespace Eshragh.ProfileActivity.Service.Endpoints;

public static class GroupsAndCollaborationEndpoints
{
    private static string Slugify(string name)
    {
        var cleaned = Regex.Replace((name ?? string.Empty).Trim().ToLowerInvariant(), @"[\s_]+", "-");
        cleaned = Regex.Replace(cleaned, @"[^a-z0-9\u0600-\u06ff-]", string.Empty).Trim('-');
        return string.IsNullOrWhiteSpace(cleaned) ? $"grp-{Guid.NewGuid():N}"[..10] : cleaned;
    }

    private static async Task<GroupEntity?> FindGroupAsync(ProfileActivityDbContext db, string idOrName)
    {
        var decoded = Uri.UnescapeDataString(idOrName ?? string.Empty).Trim();
        var lower = decoded.ToLowerInvariant();
        var all = await db.Groups.ToListAsync();
        return all.FirstOrDefault(g =>
            string.Equals(g.Id, decoded, StringComparison.OrdinalIgnoreCase) ||
            string.Equals(g.Slug, lower, StringComparison.OrdinalIgnoreCase) ||
            string.Equals(g.Name, decoded, StringComparison.OrdinalIgnoreCase));
    }

    private static async Task<bool> IsGroupManagerAsync(ProfileActivityDbContext db, GroupEntity group, HttpContext ctx)
    {
        if (ctx.User.IsAdminOrDeveloper()) return true;
        var uid = ctx.User.GetUserId();
        var phone = ctx.User.GetPhone();
        if (group.OwnerUserId == uid || group.OwnerPhone == phone) return true;
        return await db.GroupMembers.AnyAsync(m =>
            m.GroupId == group.Id &&
            (m.UserId == uid || m.UserPhone == phone) &&
            m.MemberRole == "manager");
    }

    public static void MapGroupsAndCollaborationEndpoints(this WebApplication app)
    {
        var groups = app.MapGroup("/api/v1/groups");

        groups.MapGet("/", async (string? q, HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<ProfileActivityDbContext>();
            if (db is null) return Results.Ok(ApiOkResponse<object>.Success(new { items = Array.Empty<object>() }, ctx.TraceIdentifier));
            var list = await db.Groups.AsNoTracking().Where(g => g.IsActive).OrderByDescending(g => g.UpdatedAtUtc).ToListAsync();
            if (!string.IsNullOrWhiteSpace(q))
                list = list.Where(g => $"{g.Name} {g.Description} {g.Category} {g.Province}".Contains(q.Trim(), StringComparison.OrdinalIgnoreCase)).ToList();

            var memberCounts = (await db.GroupMembers.AsNoTracking().ToListAsync())
                .GroupBy(m => m.GroupId).ToDictionary(g => g.Key, g => g.Count());
            return Results.Ok(ApiOkResponse<object>.Success(new
            {
                items = list.Select(g => new
                {
                    g.Id, g.Slug, g.Name, g.Description, g.Category, g.Province, g.CoverPreset, g.OwnerUserId,
                    membersCount = memberCounts.GetValueOrDefault(g.Id, 0),
                    g.CreatedAtUtc, g.UpdatedAtUtc,
                }).ToList(),
            }, ctx.TraceIdentifier));
        });

        groups.MapPost("/", async (UpsertGroupRequest req, HttpContext ctx) =>
        {
            var name = (req.Name ?? string.Empty).Trim();
            if (name.Length < 2)
                return Results.BadRequest(ApiErrorResponse.Create("VALIDATION_ERROR", "نام گروه حداقل باید ۲ کاراکتر باشد.", 400, ctx.TraceIdentifier));

            var db = ctx.RequestServices.GetService<ProfileActivityDbContext>();
            if (db is null) return Results.Json(ApiErrorResponse.Create("DB_REQUIRED", "نیازمند پایگاه داده فعال است.", 503, ctx.TraceIdentifier), statusCode: 503);

            var id = $"grp-{Guid.NewGuid():N}"[..12];
            var baseSlug = Slugify(req.Slug ?? name);
            var slug = await db.Groups.AnyAsync(g => g.Slug == baseSlug) ? $"{baseSlug}-{id[^4..]}" : baseSlug;
            var now = DateTimeOffset.UtcNow;

            var group = new GroupEntity
            {
                Id = id,
                Slug = slug,
                Name = name[..Math.Min(120, name.Length)],
                Description = (req.Description ?? string.Empty).Trim(),
                Category = (req.Category ?? string.Empty).Trim(),
                Province = (req.Province ?? string.Empty).Trim(),
                CoverPreset = string.IsNullOrWhiteSpace(req.CoverPreset) ? "classic-navy" : req.CoverPreset.Trim(),
                OwnerUserId = ctx.User.GetUserId(),
                OwnerPhone = ctx.User.GetPhone(),
                IsActive = true,
                CreatedAtUtc = now,
                UpdatedAtUtc = now,
            };
            db.Groups.Add(group);
            db.GroupMembers.Add(new GroupMemberEntity
            {
                Id = $"gm-{Guid.NewGuid():N}"[..12],
                GroupId = id,
                UserId = ctx.User.GetUserId(),
                UserPhone = ctx.User.GetPhone(),
                FullName = ctx.User.GetFullName(),
                MemberRole = "manager",
                JoinedAtUtc = now,
            });
            await db.SaveChangesAsync();
            return Results.Created($"/api/v1/groups/{id}", ApiOkResponse<object>.Success(group, ctx.TraceIdentifier));
        }).RequireAuthorization(EshraghPolicies.Authenticated);

        groups.MapGet("/{id}", async (string id, HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<ProfileActivityDbContext>();
            if (db is null) return Results.NotFound();
            var group = await FindGroupAsync(db, id);
            if (group is null) return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "گروه مورد نظر یافت نشد.", 404, ctx.TraceIdentifier));

            var members = await db.GroupMembers.AsNoTracking().Where(m => m.GroupId == group.Id).OrderBy(m => m.JoinedAtUtc).ToListAsync();
            var media = await db.GroupMedia.AsNoTracking().Where(m => m.GroupId == group.Id).OrderByDescending(m => m.CreatedAtUtc).ToListAsync();
            var memberPhones = members.Select(m => m.UserPhone).Where(p => !string.IsNullOrWhiteSpace(p)).ToHashSet(StringComparer.Ordinal);
            var activities = (await db.ActivityCards.AsNoTracking().Where(c => c.ArchivedAtUtc == null).ToListAsync())
                .Where(c => memberPhones.Contains(c.OwnerPhone))
                .OrderByDescending(c => c.CreatedAtUtc)
                .Take(20)
                .ToList();

            return Results.Ok(ApiOkResponse<object>.Success(new { group, members, media, activities }, ctx.TraceIdentifier));
        });

        groups.MapPut("/{id}", async (string id, UpsertGroupRequest req, HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<ProfileActivityDbContext>();
            if (db is null) return Results.Json(ApiErrorResponse.Create("DB_REQUIRED", "نیازمند پایگاه داده فعال است.", 503, ctx.TraceIdentifier), statusCode: 503);
            var group = await FindGroupAsync(db, id);
            if (group is null) return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "گروه یافت نشد.", 404, ctx.TraceIdentifier));
            if (!await IsGroupManagerAsync(db, group, ctx))
                return Results.Json(ApiErrorResponse.Create("FORBIDDEN", "فقط مدیر گروه یا مدیر سامانه مجاز به ویرایش هستند.", 403, ctx.TraceIdentifier), statusCode: 403);

            if (!string.IsNullOrWhiteSpace(req.Name)) group.Name = req.Name.Trim()[..Math.Min(120, req.Name.Trim().Length)];
            if (req.Description is not null) group.Description = req.Description.Trim();
            if (req.Category is not null) group.Category = req.Category.Trim();
            if (req.Province is not null) group.Province = req.Province.Trim();
            if (!string.IsNullOrWhiteSpace(req.CoverPreset)) group.CoverPreset = req.CoverPreset.Trim();
            group.UpdatedAtUtc = DateTimeOffset.UtcNow;
            await db.SaveChangesAsync();
            return Results.Ok(ApiOkResponse<object>.Success(group, ctx.TraceIdentifier));
        }).RequireAuthorization(EshraghPolicies.Authenticated);

        groups.MapDelete("/{id}", async (string id, HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<ProfileActivityDbContext>();
            if (db is null) return Results.Json(ApiErrorResponse.Create("DB_REQUIRED", "نیازمند پایگاه داده فعال است.", 503, ctx.TraceIdentifier), statusCode: 503);
            var group = await FindGroupAsync(db, id);
            if (group is null) return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "گروه یافت نشد.", 404, ctx.TraceIdentifier));
            if (!await IsGroupManagerAsync(db, group, ctx))
                return Results.Json(ApiErrorResponse.Create("FORBIDDEN", "فقط مدیر گروه یا مدیر سامانه مجاز به حذف هستند.", 403, ctx.TraceIdentifier), statusCode: 403);

            db.GroupMembers.RemoveRange(await db.GroupMembers.Where(m => m.GroupId == group.Id).ToListAsync());
            db.GroupMedia.RemoveRange(await db.GroupMedia.Where(m => m.GroupId == group.Id).ToListAsync());
            db.Groups.Remove(group);
            await db.SaveChangesAsync();
            return Results.Ok(ApiOkResponse<object>.Success(new { deleted = true, id = group.Id }, ctx.TraceIdentifier));
        }).RequireAuthorization(EshraghPolicies.Authenticated);

        groups.MapGet("/{id}/members", async (string id, HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<ProfileActivityDbContext>();
            if (db is null) return Results.NotFound();
            var group = await FindGroupAsync(db, id);
            if (group is null) return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "گروه یافت نشد.", 404, ctx.TraceIdentifier));
            var members = await db.GroupMembers.AsNoTracking().Where(m => m.GroupId == group.Id).OrderBy(m => m.JoinedAtUtc).ToListAsync();
            return Results.Ok(ApiOkResponse<object>.Success(new { items = members }, ctx.TraceIdentifier));
        });

        groups.MapPost("/{id}/members", async (string id, AddGroupMemberRequest req, HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<ProfileActivityDbContext>();
            if (db is null) return Results.Json(ApiErrorResponse.Create("DB_REQUIRED", "نیازمند پایگاه داده فعال است.", 503, ctx.TraceIdentifier), statusCode: 503);
            var group = await FindGroupAsync(db, id);
            if (group is null) return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "گروه یافت نشد.", 404, ctx.TraceIdentifier));
            if (!await IsGroupManagerAsync(db, group, ctx))
                return Results.Json(ApiErrorResponse.Create("FORBIDDEN", "مدیریت اعضا فقط توسط مدیر گروه مجاز است.", 403, ctx.TraceIdentifier), statusCode: 403);

            var memberUserId = (req.UserId ?? string.Empty).Trim();
            if (string.IsNullOrWhiteSpace(memberUserId))
                return Results.BadRequest(ApiErrorResponse.Create("VALIDATION_ERROR", "شناسه کاربر عضو الزامی است.", 400, ctx.TraceIdentifier));

            var existing = await db.GroupMembers.FirstOrDefaultAsync(m => m.GroupId == group.Id && m.UserId == memberUserId);
            if (existing is not null)
            {
                existing.MemberRole = string.IsNullOrWhiteSpace(req.MemberRole) ? existing.MemberRole : req.MemberRole.Trim();
                if (!string.IsNullOrWhiteSpace(req.FullName)) existing.FullName = req.FullName.Trim();
                await db.SaveChangesAsync();
                return Results.Ok(ApiOkResponse<object>.Success(existing, ctx.TraceIdentifier));
            }

            var member = new GroupMemberEntity
            {
                Id = $"gm-{Guid.NewGuid():N}"[..12],
                GroupId = group.Id,
                UserId = memberUserId,
                UserPhone = (req.UserPhone ?? string.Empty).Trim(),
                FullName = string.IsNullOrWhiteSpace(req.FullName) ? memberUserId : req.FullName.Trim(),
                MemberRole = string.IsNullOrWhiteSpace(req.MemberRole) ? "member" : req.MemberRole.Trim(),
                JoinedAtUtc = DateTimeOffset.UtcNow,
            };
            db.GroupMembers.Add(member);
            await db.SaveChangesAsync();
            return Results.Created($"/api/v1/groups/{group.Id}/members/{member.UserId}", ApiOkResponse<object>.Success(member, ctx.TraceIdentifier));
        }).RequireAuthorization(EshraghPolicies.Authenticated);

        groups.MapDelete("/{id}/members/{userId}", async (string id, string userId, HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<ProfileActivityDbContext>();
            if (db is null) return Results.Json(ApiErrorResponse.Create("DB_REQUIRED", "نیازمند پایگاه داده فعال است.", 503, ctx.TraceIdentifier), statusCode: 503);
            var group = await FindGroupAsync(db, id);
            if (group is null) return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "گروه یافت نشد.", 404, ctx.TraceIdentifier));

            var isSelf = string.Equals(userId, ctx.User.GetUserId(), StringComparison.Ordinal);
            if (!isSelf && !await IsGroupManagerAsync(db, group, ctx))
                return Results.Json(ApiErrorResponse.Create("FORBIDDEN", "اجازه حذف این عضو را ندارید.", 403, ctx.TraceIdentifier), statusCode: 403);

            var member = await db.GroupMembers.FirstOrDefaultAsync(m => m.GroupId == group.Id && m.UserId == userId);
            if (member is null) return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "عضو یافت نشد.", 404, ctx.TraceIdentifier));
            db.GroupMembers.Remove(member);
            await db.SaveChangesAsync();
            return Results.Ok(ApiOkResponse<object>.Success(new { deleted = true, userId }, ctx.TraceIdentifier));
        }).RequireAuthorization(EshraghPolicies.Authenticated);

        groups.MapGet("/{id}/media", async (string id, HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<ProfileActivityDbContext>();
            if (db is null) return Results.NotFound();
            var group = await FindGroupAsync(db, id);
            if (group is null) return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "گروه یافت نشد.", 404, ctx.TraceIdentifier));
            var media = await db.GroupMedia.AsNoTracking().Where(m => m.GroupId == group.Id).OrderByDescending(m => m.CreatedAtUtc).ToListAsync();
            return Results.Ok(ApiOkResponse<object>.Success(new { items = media }, ctx.TraceIdentifier));
        });

        groups.MapPost("/{id}/media", async (string id, AddGroupMediaRequest req, HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<ProfileActivityDbContext>();
            if (db is null) return Results.Json(ApiErrorResponse.Create("DB_REQUIRED", "نیازمند پایگاه داده فعال است.", 503, ctx.TraceIdentifier), statusCode: 503);
            var group = await FindGroupAsync(db, id);
            if (group is null) return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "گروه یافت نشد.", 404, ctx.TraceIdentifier));

            var isMember = await db.GroupMembers.AnyAsync(m => m.GroupId == group.Id && (m.UserId == ctx.User.GetUserId() || m.UserPhone == ctx.User.GetPhone()));
            if (!isMember && !await IsGroupManagerAsync(db, group, ctx))
                return Results.Json(ApiErrorResponse.Create("FORBIDDEN", "فقط اعضای گروه مجاز به ثبت رسانه هستند.", 403, ctx.TraceIdentifier), statusCode: 403);

            if (string.IsNullOrWhiteSpace(req.Url) || !Uri.TryCreate(req.Url.Trim(), UriKind.Absolute, out var parsed) || (parsed.Scheme != "https" && parsed.Scheme != "http"))
                return Results.BadRequest(ApiErrorResponse.Create("VALIDATION_ERROR", "آدرس رسانه معتبر نیست.", 400, ctx.TraceIdentifier));

            var media = new GroupMediaEntity
            {
                Id = $"gmd-{Guid.NewGuid():N}"[..12],
                GroupId = group.Id,
                Title = string.IsNullOrWhiteSpace(req.Title) ? "رسانه گروه" : req.Title.Trim(),
                MediaType = string.IsNullOrWhiteSpace(req.MediaType) ? "image" : req.MediaType.Trim(),
                Url = req.Url.Trim(),
                UploadedBy = ctx.User.GetUserId(),
                CreatedAtUtc = DateTimeOffset.UtcNow,
            };
            db.GroupMedia.Add(media);
            await db.SaveChangesAsync();
            return Results.Created($"/api/v1/groups/{group.Id}/media/{media.Id}", ApiOkResponse<object>.Success(media, ctx.TraceIdentifier));
        }).RequireAuthorization(EshraghPolicies.Authenticated);

        groups.MapDelete("/{id}/media/{mediaId}", async (string id, string mediaId, HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<ProfileActivityDbContext>();
            if (db is null) return Results.Json(ApiErrorResponse.Create("DB_REQUIRED", "نیازمند پایگاه داده فعال است.", 503, ctx.TraceIdentifier), statusCode: 503);
            var group = await FindGroupAsync(db, id);
            if (group is null) return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "گروه یافت نشد.", 404, ctx.TraceIdentifier));
            if (!await IsGroupManagerAsync(db, group, ctx))
                return Results.Json(ApiErrorResponse.Create("FORBIDDEN", "حذف رسانه فقط توسط مدیر گروه مجاز است.", 403, ctx.TraceIdentifier), statusCode: 403);

            var media = await db.GroupMedia.FirstOrDefaultAsync(m => m.GroupId == group.Id && m.Id == mediaId);
            if (media is null) return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "رسانه یافت نشد.", 404, ctx.TraceIdentifier));
            db.GroupMedia.Remove(media);
            await db.SaveChangesAsync();
            return Results.Ok(ApiOkResponse<object>.Success(new { deleted = true, mediaId }, ctx.TraceIdentifier));
        }).RequireAuthorization(EshraghPolicies.Authenticated);

        var collabs = app.MapGroup("/api/v1/activities/collaboration-requests").RequireAuthorization(EshraghPolicies.Authenticated);
        collabs.MapGet("/", async (HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<ProfileActivityDbContext>();
            if (db is null) return Results.Ok(ApiOkResponse<object>.Success(new { items = Array.Empty<object>() }, ctx.TraceIdentifier));
            var phone = ctx.User.GetPhone();
            var uid = ctx.User.GetUserId();
            var items = await db.CollaborationRequests.AsNoTracking()
                .Where(r => r.SenderPhone == phone || r.TargetPhone == phone || r.SenderUserId == uid || r.TargetUserId == uid)
                .OrderByDescending(r => r.CreatedAtUtc)
                .ToListAsync();
            return Results.Ok(ApiOkResponse<object>.Success(new { items }, ctx.TraceIdentifier));
        });

        collabs.MapPost("/", async (CreateCollaborationRequest req, HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<ProfileActivityDbContext>();
            if (db is null) return Results.Json(ApiErrorResponse.Create("DB_REQUIRED", "نیازمند پایگاه داده فعال است.", 503, ctx.TraceIdentifier), statusCode: 503);
            var now = DateTimeOffset.UtcNow;
            var entity = new CollaborationRequestEntity
            {
                Id = $"col-{Guid.NewGuid():N}"[..12],
                SenderUserId = ctx.User.GetUserId(),
                SenderPhone = ctx.User.GetPhone(),
                SenderName = ctx.User.GetFullName(),
                TargetUserId = (req.TargetUserId ?? string.Empty).Trim(),
                TargetPhone = (req.TargetPhone ?? string.Empty).Trim(),
                TargetCardId = (req.TargetCardId ?? string.Empty).Trim(),
                Message = (req.Message ?? "درخواست همکاری").Trim(),
                Status = "pending",
                CreatedAtUtc = now,
                UpdatedAtUtc = now,
            };
            db.CollaborationRequests.Add(entity);
            await db.SaveChangesAsync();
            return Results.Created($"/api/v1/activities/collaboration-requests/{entity.Id}", ApiOkResponse<object>.Success(entity, ctx.TraceIdentifier));
        });
    }
}

public sealed record UpsertGroupRequest(string? Name, string? Slug, string? Description, string? Category, string? Province, string? CoverPreset);
public sealed record AddGroupMemberRequest(string? UserId, string? UserPhone, string? FullName, string? MemberRole);
public sealed record AddGroupMediaRequest(string? Title, string? MediaType, string? Url);
public sealed record CreateCollaborationRequest(string? TargetUserId, string? TargetPhone, string? TargetCardId, string? Message);
