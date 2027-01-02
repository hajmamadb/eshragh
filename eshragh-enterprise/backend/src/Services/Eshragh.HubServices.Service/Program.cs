using System.Collections.Concurrent;
using System.Text.Json;
using Eshragh.BuildingBlocks.Contracts.Common;
using Eshragh.BuildingBlocks.Infrastructure.Messaging;
using Eshragh.BuildingBlocks.Infrastructure.Observability;
using Eshragh.BuildingBlocks.Infrastructure.Persistence;
using Eshragh.BuildingBlocks.Infrastructure.Security;
using Eshragh.HubServices.Service.Data;
using Microsoft.EntityFrameworkCore;

var builder = WebApplication.CreateBuilder(args);
builder.WebHost.UseUrls("http://localhost:5107");

var storageOptions = builder.Configuration.GetSection(StorageOptions.SectionName).Get<StorageOptions>() ?? new StorageOptions();
var outboxOptions = builder.Services.AddEshraghOutboxRelay<HubServicesDbContext>(builder.Configuration, storageOptions.IsPostgresEnabled);
ProductionStartupGuard.EnforceOrThrow(builder.Environment, storageOptions, outboxOptions, requireDatabase: true);

if (storageOptions.IsPostgresEnabled)
{
    builder.Services.AddDbContext<HubServicesDbContext>(o => o.UseNpgsql(storageOptions.PostgresConnectionString));
}
builder.Services.AddEshraghAuth(builder.Configuration, builder.Environment, useHttpSessionValidator: true);
builder.AddEshraghObservability("Eshragh.HubServices.Service");

var app = builder.Build();
app.UseEshraghCorrelationId();
app.UseEshraghAuth();
app.MapOutboxDiagnostics<HubServicesDbContext>();

var requests = new ConcurrentDictionary<string, HubServiceRequestDto>();
var services = new ConcurrentDictionary<string, HubServiceDto>();

var initialServices = new[]
{
    new HubServiceDto("srv-meeting", "اتاق گفتگو", "فضاهای کاری", 1, "ظرفیت: ۱۳ نفر", "اتاق گفتگوی فشرده و کارآمد مناسب نشست‌های تخصصی و جلسات همفکری با مساحت ۱۵ متر مربع.", ["جلسه همفکری", "جلسه گروهی", "مشاوره"]),
    new HubServiceDto("srv-studio", "استودیو اشراق", "فضاهای کاری", 2, "ظرفیت: ۹ نفر", "مجهز به پرده کروماکی، تجهیزات حرفه‌ای صدابرداری و تصویربرداری برای تولید پادکست و ویدیو.", ["ضبط تصویری", "ضبط صوتی"]),
    new HubServiceDto("srv-cinema", "سالن سینما اشراق", "فضاهای کاری", 5, "ظرفیت: ۴۲ نفر", "سالن مجهز به سیستم صوت و تصویر استاندارد برای اکران فیلم، نشست تخصصی و همایش.", ["پخش فیلم", "همایش", "تدریس"]),
    new HubServiceDto("srv-dns", "دسترسی به سرویس «شکن برنزی»", "سایر خدمات", 10, null, "اشتراک سالانه شکن برنزی ویژه کنشگران دینی و رسانه‌ای فعال در تولید محتوا و توسعه ابزار.", ["زیرساخت", "ابزار دیجیتال"]),
    new HubServiceDto("srv-ai", "اکانت هوش مصنوعی", "سایر خدمات", 10, null, "اکانت ۴ ماهه حرفه‌ای با دسترسی به مدل‌های پیشرفته هوش مصنوعی برای پژوهش و تولید محتوا.", ["هوش مصنوعی", "تولید محتوا"]),
    new HubServiceDto("srv-host", "هاست دایرکت ادمین", "هاست و میزبانی", 15, null, "خدمات میزبانی وب لینوکسی اشراق برای پشتیبانی از وب‌سایت‌ها و فعالیت‌های تبلیغی و تخصصی.", ["هاست لینوکس", "میزبانی وب"]),
    new HubServiceDto("srv-vps", "سرور مجازی اختصاصی (VPS)", "هاست و میزبانی", 25, null, "منابع اختصاصی برای میزبانی ربات‌ها، سامانه‌های رسانه‌ای و سرویس‌های میکروسرویس.", ["سرور", "پشتیبانی"]),
    new HubServiceDto("srv-design", "مشاوره و طراحی هویت بصری", "سایر خدمات", 8, null, "همراهی تیم طراحی برای برندینگ کانال‌ها، صفحه‌آرایی و استانداردسازی گرافیک رسانه‌ای.", ["گرافیک", "برندینگ"]),
    new HubServiceDto("srv-cowork", "میز کار اشتراکی اشراق", "فضاهای کاری", 1, "ظرفیت: ۲۰ نفر", "فضای کار آرام با اینترنت فیبرنوری مناسب تولید محتوا، برنامه‌نویسی و کار تیمی روزانه.", ["فیبرنوری", "کار اشتراکی"]),
};
foreach (var s in initialServices) services[s.Id] = s;

static HubServiceDto ToDto(HubServiceEntity e)
{
    IReadOnlyList<string> tags;
    try { tags = JsonSerializer.Deserialize<List<string>>(e.TagsJson) ?? []; }
    catch { tags = []; }
    return new HubServiceDto(e.Id, e.Title, e.Category, e.CostBaha, e.CapacityLabel, e.Summary, tags);
}

app.MapGet("/health/live", () => Results.Ok(new { status = "healthy", service = "Eshragh.HubServices.Service" }));
app.MapEshraghReadyHealth<HubServicesDbContext>(storageOptions, outboxOptions);

var api = app.MapGroup("/api/v1/hub-services");

api.MapGet("/services", async (string? category, HttpContext ctx) =>
{
    var db = ctx.RequestServices.GetService<HubServicesDbContext>();
    IEnumerable<HubServiceDto> items;
    if (db is not null)
    {
        var rows = await db.Services.AsNoTracking().OrderBy(s => s.SortOrder).ToListAsync();
        items = rows.Select(ToDto);
    }
    else
    {
        items = services.Values;
    }

    if (!string.IsNullOrWhiteSpace(category) && category != "همه")
        items = items.Where(s => string.Equals(s.Category, category, StringComparison.OrdinalIgnoreCase));

    return Results.Ok(ApiOkResponse<object>.Success(new { items = items.ToList() }, ctx.TraceIdentifier));
});

api.MapPost("/services", async (CreateHubServiceDto req, HttpContext ctx) =>
{
    if (string.IsNullOrWhiteSpace(req.Title) || string.IsNullOrWhiteSpace(req.Summary))
        return Results.BadRequest(ApiErrorResponse.Create("VALIDATION_ERROR", "عنوان و توضیح خدمت الزامی هستند.", 400, ctx.TraceIdentifier));

    var id = $"srv-{Guid.NewGuid():N}"[..10];
    var tags = req.Tags is { Count: > 0 } ? req.Tags : ["خدمت اختصاصی"];
    var dto = new HubServiceDto(id, req.Title.Trim(), req.Category, Math.Max(0, req.CostBaha), string.IsNullOrWhiteSpace(req.CapacityLabel) ? null : req.CapacityLabel.Trim(), req.Summary.Trim(), tags);

    var db = ctx.RequestServices.GetService<HubServicesDbContext>();
    if (db is not null)
    {
        db.Services.Add(new HubServiceEntity
        {
            Id = id,
            Title = dto.Title,
            Category = dto.Category,
            CostBaha = dto.CostBaha,
            CapacityLabel = dto.CapacityLabel,
            Summary = dto.Summary,
            TagsJson = JsonSerializer.Serialize(tags),
            Status = "active",
            SortOrder = 100,
            UpdatedAtUtc = DateTimeOffset.UtcNow,
        });
        await db.SaveChangesAsync();
        return Results.Created($"/api/v1/hub-services/services/{id}", ApiOkResponse<HubServiceDto>.Success(dto, ctx.TraceIdentifier));
    }

    services[id] = dto;
    return Results.Created($"/api/v1/hub-services/services/{id}", ApiOkResponse<HubServiceDto>.Success(dto, ctx.TraceIdentifier));
}).RequireAuthorization(EshraghPolicies.AdminOnly);

api.MapDelete("/services/{id}", async (string id, HttpContext ctx) =>
{
    var db = ctx.RequestServices.GetService<HubServicesDbContext>();
    if (db is not null)
    {
        var entity = await db.Services.FirstOrDefaultAsync(s => s.Id == id);
        if (entity is null) return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "خدمت مورد نظر یافت نشد.", 404, ctx.TraceIdentifier));
        db.Services.Remove(entity);
        await db.SaveChangesAsync();
        return Results.Ok(ApiOkResponse<object>.Success(new { deleted = true, id }, ctx.TraceIdentifier));
    }

    if (!services.TryRemove(id, out _))
        return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "خدمت مورد نظر یافت نشد.", 404, ctx.TraceIdentifier));
    return Results.Ok(ApiOkResponse<object>.Success(new { deleted = true, id }, ctx.TraceIdentifier));
}).RequireAuthorization(EshraghPolicies.AdminOnly);

api.MapPost("/services/{id}/requests", async (string id, CreateHubRequestDto req, HttpContext ctx) =>
{
    if (!EshraghUserContext.EnsureMatchesSessionUser(ctx.User, null, req.UserPhone))
        return Results.Json(ApiErrorResponse.Create("FORBIDDEN", "ثبت درخواست خدمت به نام کاربر دیگر مجاز نیست.", 403, ctx.TraceIdentifier), statusCode: 403);

    var userPhone = ctx.User.GetPhone();
    var reqId = $"hreq-{Guid.NewGuid():N}"[..10];
    var now = DateTimeOffset.UtcNow;

    var db = ctx.RequestServices.GetService<HubServicesDbContext>();
    if (db is not null)
    {
        var svc = await db.Services.AsNoTracking().FirstOrDefaultAsync(s => s.Id == id);
        if (svc is null) return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "خدمت مورد نظر یافت نشد.", 404, ctx.TraceIdentifier));
        db.Requests.Add(new HubServiceRequestEntity { Id = reqId, ServiceId = id, ServiceTitle = svc.Title, UserPhone = userPhone, Note = req.Note, Status = "pending", CreatedAtUtc = now });
        await db.SaveChangesAsync();
        return Results.Created($"/api/v1/hub-services/requests/{reqId}", ApiOkResponse<HubServiceRequestDto>.Success(new HubServiceRequestDto(reqId, id, svc.Title, userPhone, req.Note, "pending", now), ctx.TraceIdentifier));
    }

    if (!services.TryGetValue(id, out var service))
        return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "خدمت مورد نظر یافت نشد.", 404, ctx.TraceIdentifier));
    var dto = new HubServiceRequestDto(reqId, id, service.Title, userPhone, req.Note, "pending", now);
    requests[reqId] = dto;
    return Results.Created($"/api/v1/hub-services/requests/{reqId}", ApiOkResponse<HubServiceRequestDto>.Success(dto, ctx.TraceIdentifier));
}).RequireAuthorization(EshraghPolicies.Authenticated);

app.Run();

record HubServiceDto(string Id, string Title, string Category, int CostBaha, string? CapacityLabel, string Summary, IReadOnlyList<string> Tags);
record CreateHubServiceDto(string Title, string Category, int CostBaha, string? CapacityLabel, string Summary, IReadOnlyList<string>? Tags);
record CreateHubRequestDto(string? Note, string? UserPhone = null);
record HubServiceRequestDto(string Id, string ServiceId, string ServiceTitle, string UserPhone, string? Note, string Status, DateTimeOffset CreatedAt);
